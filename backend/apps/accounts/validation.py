import re
from datetime import date
from django.core.validators import validate_email
from django.core.exceptions import ValidationError


def validate_additional(data):
    fields = ('mobile_number', 'date_of_birth', 'gender', 'hostel_address', 'address', 'personal_email')
    details = {key: str(data.get(key, '')).strip() for key in fields}
    if any(not value for value in details.values()):
        raise ValueError('Complete mobile number, date of birth, gender, both addresses and personal email.')
    if not re.fullmatch(r'\+?[0-9 ()-]{7,20}', details['mobile_number']):
        raise ValueError('Enter a valid mobile number.')
    try:
        born = date.fromisoformat(details['date_of_birth'])
        if born >= date.today() or born.year < 1900:
            raise ValueError()
    except ValueError:
        raise ValueError('Enter a valid past date of birth in YYYY-MM-DD format.')
    if details['gender'] not in ('female', 'male', 'other', 'prefer_not_to_say'):
        raise ValueError('Choose a gender option.')
    if any(len(details[key]) > 1000 for key in ('hostel_address', 'address')):
        raise ValueError('Addresses must be shorter than 1000 characters.')
    try:
        validate_email(details['personal_email'])
    except ValidationError:
        raise ValueError('Enter a valid personal email address.')
    return details
