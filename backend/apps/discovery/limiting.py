import hashlib
import hmac
import ipaddress
import math
import uuid

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .models import GuestWindow

RATE_MESSAGE = 'Too many requests. Please wait a moment or sign in for unlimited access.'


def client_ip(request):
    def parse(value):
        try:
            return ipaddress.ip_address(value.strip())
        except ValueError:
            return None

    peer = parse(request.META.get('REMOTE_ADDR', ''))
    networks = [ipaddress.ip_network(cidr.strip()) for cidr in settings.DISCOVERY_TRUSTED_PROXIES]

    def trusted(address):
        return address is not None and any(address in network for network in networks)

    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    if trusted(peer) and forwarded and len(forwarded) <= 2048:
        chain = [parse(part) for part in forwarded.split(',')]
        if all(chain):
            address = peer
            for previous in reversed(chain):
                if not trusted(address):
                    break
                address = previous
            return str(address)
    return str(peer) if peer is not None else 'unknown'


def ip_key(request, bucket='search'):
    scope = 'discovery-guest:' if bucket == 'search' else 'discovery-availability:'
    return hmac.new(settings.SECRET_KEY.encode(),
                    (scope + client_ip(request)).encode(), hashlib.sha256).hexdigest()


# Redis owns the clock and executes the complete sliding-window decision atomically.
REDIS_WINDOW = """
local t = redis.call('TIME')
local now = t[1] * 1000 + math.floor(t[2] / 1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - 60000)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then
    local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
    return math.max(1, math.ceil((tonumber(oldest[2]) + 60000 - now) / 1000))
end
redis.call('ZADD', KEYS[1], now, ARGV[1])
redis.call('PEXPIRE', KEYS[1], 60000)
return 0
"""


def guest_wait(request, bucket='search', limit=30):
    if request.user.is_authenticated:
        return 0
    key = ip_key(request, bucket)
    if settings.DISCOVERY_REDIS_URL:
        import redis
        # A configured Redis outage fails closed. Switching counters mid-window
        # would allow a guest to consume another 30 requests.
        client = redis.Redis.from_url(settings.DISCOVERY_REDIS_URL,
                                      socket_connect_timeout=1, socket_timeout=1)
        try:
            return int(client.eval(REDIS_WINDOW, 1, 'discovery:guest:' + key, uuid.uuid4().hex, limit))
        finally:
            client.close()
    # Existing PostgreSQL provides a shared, race-free fallback without Redis.
    # Read the clock AFTER acquiring the row lock to preserve rolling semantics.
    with transaction.atomic():
        GuestWindow.objects.get_or_create(key=key)
        row = GuestWindow.objects.select_for_update().get(key=key)
        now = timezone.now().timestamp()
        active = [stamp for stamp in row.timestamps if stamp > now - 60]
        if len(active) >= limit:
            return max(1, math.ceil(active[0] + 60 - now))
        row.timestamps = active + [now]
        row.save(update_fields=['timestamps', 'updated_at'])
    return 0
