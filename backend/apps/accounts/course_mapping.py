import re
from .models import CourseMapping, PatronCategory


def normalize_course(value):
    return re.sub(r'[^a-z0-9]', '', str(value or '').casefold())


def category_for(course):
    key = normalize_course(course)
    mapping = CourseMapping.objects.filter(course=key).first()
    if mapping and PatronCategory.objects.filter(code=mapping.category).exists():
        return mapping.category
    return ''


def refresh_registration(registration):
    directory = registration.identity.directory
    course = directory.get('course') or directory.get('programme', '')
    previous = (registration.category, registration.manual_review)
    registration.category = category_for(course)
    keys = ('full_name', 'email', 'department', 'course', 'entry_number', 'user_id')
    changed = any((normalize_course(registration.details.get(key, '')) != normalize_course(course)) if key == 'course' else (str(registration.details.get(key, '')).strip() != str(directory.get(key, '')).strip()) for key in keys)
    registration.manual_review = changed or not bool(registration.category)
    if previous != (registration.category, registration.manual_review):
        registration.save(update_fields=['category', 'manual_review'])
    return not registration.manual_review
