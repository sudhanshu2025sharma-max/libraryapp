from django import forms


class ProfileForm(forms.Form):
    display_name = forms.CharField(max_length=100, required=False)
    bio = forms.CharField(max_length=280, required=False)
    mobile_number = forms.RegexField(r'^\+?[0-9 ()-]{7,20}$', required=False, max_length=20)
    personal_email = forms.EmailField(required=False)
    hostel_address = forms.CharField(max_length=1000, required=False)
    address = forms.CharField(max_length=1000, required=False)
    date_of_birth = forms.DateField(required=False)
    gender = forms.ChoiceField(choices=[('', 'Not set'), ('female','Female'),('male','Male'),('other','Other'),('prefer_not_to_say','Prefer not to say')], required=False)
    usage_consent = forms.BooleanField(required=False)

    def clean_date_of_birth(self):
        from django.utils import timezone
        value = self.cleaned_data['date_of_birth']
        if value and (value >= timezone.localdate() or value.year < 1900):
            raise forms.ValidationError('Enter a valid past date.')
        return value
