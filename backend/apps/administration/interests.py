"""Staff review queue; suggestions do not automatically become selectable topics."""
from django import forms
from django.core.paginator import Paginator
from django.http import HttpResponseBadRequest
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_http_methods
from apps.accounts.models import MissingTopicRequest
from .auth import staff_required


@staff_required
@require_http_methods(['GET', 'POST'])
def topic_requests(request):
    if request.method == 'POST':
        try:
            identifier = forms.IntegerField(min_value=1).clean(request.POST.get('suggestion_id'))
        except forms.ValidationError:
            return HttpResponseBadRequest('Choose a valid topic suggestion.')
        suggestion = get_object_or_404(MissingTopicRequest, pk=identifier)
        suggestion.reviewed = True
        suggestion.save(update_fields=['reviewed'])
        return redirect('/admin/topic-requests/')
    rows = MissingTopicRequest.objects.filter(reviewed=False).select_related('identity').order_by('created_at', 'pk')
    return render(request, 'admin/accounts_membership/topic_requests.html', {
        'page': Paginator(rows, 30).get_page(request.GET.get('page')), 'section': 'topic_requests'})


class TermPresentationForm(forms.Form):
    display_name = forms.CharField(max_length=100)
    aliases = forms.CharField(required=False, widget=forms.Textarea)
    summary = forms.CharField(required=False, max_length=280, widget=forms.Textarea)

    def clean_aliases(self):
        return list(dict.fromkeys(line.strip() for line in self.cleaned_data['aliases'].splitlines() if line.strip()))[:30]


@staff_required
@require_http_methods(['GET', 'POST'])
def vocabulary_labels(request):
    from apps.accounts.models import AcademicTerm
    term = get_object_or_404(AcademicTerm, pk=request.GET.get('term') or request.POST.get('term')) if request.GET.get('term') or request.POST.get('term') else None
    form = TermPresentationForm(request.POST if request.method == 'POST' else None,
        initial={'display_name': term.display_name or term.label[:100], 'aliases': '\n'.join(term.aliases), 'summary': term.summary} if term else None)
    if request.method == 'POST' and term and form.is_valid():
        for key, value in form.cleaned_data.items():
            setattr(term, key, value)
        term.save(update_fields=['display_name', 'aliases', 'summary', 'updated_at'])
        return redirect('/admin/interest-labels/?term=' + term.pk)
    query = request.GET.get('q', '').strip()[:100]
    from django.db.models import Q
    rows = AcademicTerm.objects.filter(active=True)
    if query:
        rows = rows.filter(Q(label__icontains=query) | Q(display_name__icontains=query))
    return render(request, 'admin/accounts_membership/interest_labels.html', {'form': form, 'term': term,
        'page': Paginator(rows, 25).get_page(request.GET.get('page')), 'query': query, 'section': 'interest_labels'})


@staff_required
@require_http_methods(['GET'])
def sdi_quality(request):
    from django.db.models import Count
    from apps.sdi.models import Resource, ResourceTopic, Feedback, PipelineState
    total = Resource.objects.filter(active=True).count()
    mapped = ResourceTopic.objects.filter(resource__active=True).values('resource_id').distinct().count()
    return render(request, 'admin/accounts_membership/sdi_quality.html', {
        'total': total, 'mapped': mapped, 'unmapped': max(0, total - mapped),
        'feedback': Feedback.objects.values('preference').annotate(count=Count('pk')).order_by('preference'),
        'saved': Feedback.objects.filter(saved=True).count(),
        'sources': PipelineState.objects.order_by('source'), 'section': 'sdi_quality'})
