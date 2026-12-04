import io
from html import escape
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, Image
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib import colors
from reportlab.lib.utils import ImageReader
from .storage import read, save
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from pathlib import Path


def generate(registration):
    identity = registration.identity
    output = io.BytesIO()
    styles = getSampleStyleSheet()
    font = Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
    if font.exists():
        if 'LibrarySans' not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(TTFont('LibrarySans', str(font)))
            pdfmetrics.registerFontFamily('LibrarySans', normal='LibrarySans', bold='LibrarySans', italic='LibrarySans', boldItalic='LibrarySans')
        for style in styles.byName.values():
            style.fontName = 'LibrarySans'
    story = [Paragraph('IIT Delhi Central Library', styles['Title']), Paragraph('Membership application', styles['Heading2']), Spacer(1, 18)]
    for key, value in registration.details.items():
        story.append(Paragraph(f'<b>{escape(key.replace("_", " ").title())}</b>: {escape(str(value))}', styles['BodyText']))
        story.append(Spacer(1, 7))
    story += [Spacer(1, 12), Paragraph('The applicant confirmed that the information provided is valid and authentic.', styles['BodyText']), Paragraph('Application status: ' + escape(registration.get_status_display()), styles['BodyText'])]
    for kind in ('photo', 'signature'):
        file = identity.files.filter(kind=kind).first()
        if file:
            content = io.BytesIO(read(file))
            width, height = ImageReader(content).getSize()
            scale = min(150 / width, 100 / height)
            story += [Spacer(1, 12), Paragraph(kind.title(), styles['Heading3']), Image(content, width=width * scale, height=height * scale)]
    SimpleDocTemplate(output, title='Library membership application', author='IIT Delhi Central Library').build(story)
    return save(identity, 'membership_form', output.getvalue(), 'application/pdf', 'pdf')
