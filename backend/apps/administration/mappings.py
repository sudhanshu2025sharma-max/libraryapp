from django import forms
from django.contrib import messages
from django.db import transaction
from django.shortcuts import redirect, render
from apps.accounts.models import CourseMapping, PatronCategory, Registration
from apps.accounts.course_mapping import normalize_course, refresh_registration
from .auth import staff_required


class MappingForm(forms.Form):
    course = forms.CharField(max_length=150)
    category = forms.ModelChoiceField(queryset=PatronCategory.objects.all(), to_field_name='code')
    def clean_course(self):
        value = normalize_course(self.cleaned_data['course'])
        if not value:
            raise forms.ValidationError('Enter a course name.')
        return value


@staff_required
def course_mappings(request):
    form = MappingForm(request.POST if request.method == 'POST' else None)
    if request.method == 'POST':
        with transaction.atomic():
            if request.POST.get('action') == 'delete':
                CourseMapping.objects.filter(pk=request.POST.get('mapping_id')).delete()
                messages.success(request, 'Course mapping removed.')
            elif form.is_valid():
                CourseMapping.objects.update_or_create(course=form.cleaned_data['course'], defaults={'category': form.cleaned_data['category'].code})
                messages.success(request, 'Course mapping saved.')
            else:
                return render(request, 'admin/accounts_membership/mappings.html', {'form': form, 'mappings': CourseMapping.objects.order_by('category','course'), 'section':'mappings'})
            # Re-evaluate pending requests against current trusted directory data.
            for reg in Registration.objects.select_related('identity').filter(status='pending', identity__user__is_active=True):
                refresh_registration(reg)
        return redirect('/admin/course-mappings/')
    return render(request, 'admin/accounts_membership/mappings.html', {'form': form, 'mappings': CourseMapping.objects.order_by('category','course'), 'section':'mappings'})
