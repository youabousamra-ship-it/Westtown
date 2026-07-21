from fastapi import APIRouter
from fastapi.responses import HTMLResponse

router = APIRouter()

EFFECTIVE = "July 21, 2026"
EMAIL = "westownphotos@gmail.com"
PRIVACY_PHONE = "810-569-3119"
TERMS_PHONE = "810-237-1100"

_STYLE = """
<style>
  :root { color-scheme: light dark; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
         max-width: 760px; margin: 0 auto; padding: 32px 20px 80px; line-height: 1.6;
         color: #111; background: #fff; }
  @media (prefers-color-scheme: dark) { body { color: #e8e8e8; background: #0c0c0c; } a { color: #7fb3ff; } h2 { color: #9ccb5b; } }
  h1 { font-size: 26px; margin-bottom: 4px; }
  h2 { font-size: 18px; margin-top: 28px; color: #4a7d1f; }
  .eff { color: #888; font-size: 14px; margin-bottom: 24px; }
  p { white-space: pre-wrap; }
  a { color: #1a5fb4; }
  .foot { margin-top: 40px; font-size: 13px; color: #888; }
</style>
"""

PRIVACY_SECTIONS = [
    ("Introduction", "Welcome to WJD Westtown. Your privacy is important to us. This Privacy Policy explains how WJD Westtown (\u201cwe,\u201d \u201cour,\u201d or \u201cus\u201d) collects, uses, stores, and protects your information when you use our mobile application.\n\nWJD Westtown is an internal business management application designed for Westtown Towing personnel. It helps manage operations including cash call tracking, sales tracking, vehicle and truck maintenance, employee management, time clock records, dispatch notes, customer information, equipment management, business reports, and other operational functions. By using the app, you agree to this Privacy Policy."),
    ("Information We Collect", "Depending on your role and how you use the app, we may collect:\n\n\u2022 Account Information: name, email address, employee ID, username, encrypted password.\n\u2022 Business Information: cash call records, sales transactions, payment status, customer names and phone numbers, vehicle information, VIN and license plate numbers, service history, dispatch information, driver assignments, work orders.\n\u2022 Vehicle & Equipment: truck maintenance records, mileage, fuel usage, repairs, inspections, equipment inventory.\n\u2022 Employee Information: time clock entries, work schedules, job assignments, performance and training records.\n\u2022 Device Information: device type, OS version, app version, crash reports, diagnostic information."),
    ("How We Use Your Information", "We use collected information to operate the application, manage towing operations, track company finances, monitor truck maintenance, improve efficiency, generate reports, authenticate users, provide customer support, maintain system security, and comply with legal obligations."),
    ("Information Sharing", "We do not sell your personal information. Information may be shared only: with authorized Westtown Towing employees; with service providers who help operate the application; when required by law; to protect legal rights or investigate fraud; and during a business merger or acquisition if applicable."),
    ("Data Security", "We use reasonable administrative, technical, and physical safeguards including encrypted connections (HTTPS/TLS), secure authentication, role-based access controls, password encryption, secure cloud storage, and regular security updates. No method of electronic transmission or storage is completely secure."),
    ("Data Retention", "Information is retained only as long as necessary for business operations, legal compliance, accounting requirements, maintenance records, and company reporting. When no longer needed, it will be securely deleted or anonymized where appropriate."),
    ("Your Rights", "Depending on applicable law, you may have the right to access your information, correct inaccurate information, request deletion of information, request a copy of your information, request correction of employee records, and contact us regarding privacy concerns. You can delete your own account in-app under More \u2192 Delete My Account. Some requests may be limited by legal or business recordkeeping obligations."),
    ("Children\u2019s Privacy", "WJD Westtown is intended solely for business use by authorized users and is not directed to children under 13. We do not knowingly collect personal information from children."),
    ("Third-Party Services", "The application may use trusted third-party services for cloud data storage, authentication, crash reporting, performance monitoring, and SMS messaging (Twilio). These providers may process information only as necessary to provide their services and are required to protect it appropriately."),
    ("SMS / Text Messages", "With customer consent (opt-in), we may send text messages such as promotions, service updates, or requests for feedback/surveys. Message and data rates may apply. Customers can opt out at any time by replying STOP. We do not share phone numbers with third parties for their own marketing."),
    ("Location Information", "If enabled by your organization or authorized by you, the application may collect location information to support towing operations, dispatching, and vehicle management. Location services can be managed through your device settings where applicable."),
    ("App Permissions", "Depending on features you use, the app may request access to: Photos (uploading logo/invoice/vehicle images), Notifications (dispatch alerts and reminders), and Network access (cloud synchronization). Permissions are requested only when needed."),
    ("Changes to This Policy", "We may update this Privacy Policy from time to time. Updates will be reflected by revising the Effective Date. Continued use after changes constitutes acceptance of the updated policy."),
    ("California & International", "California residents may have additional rights under the CCPA/CPRA, subject to legal exceptions. If the application is accessed outside the United States, your information may be transferred to and processed in the United States, where privacy laws may differ."),
]


def _page(title: str, sections, phone: str) -> str:
    body = "".join(f"<h2>{h}</h2><p>{b}</p>" for h, b in sections)
    return f"""<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} — WJD Westtown</title>{_STYLE}</head><body>
<h1>{title}</h1>
<div class="eff">WJD Westtown · Westtown Towing · Effective {EFFECTIVE}</div>
{body}
<h2>Contact</h2>
<p>WJD Westtown / Westtown Towing
Email: <a href="mailto:{EMAIL}">{EMAIL}</a>
Phone: {phone}</p>
<div class="foot">&copy; 2026 Westtown Towing. All rights reserved.</div>
</body></html>"""


@router.get("/privacy", response_class=HTMLResponse)
async def privacy_policy():
    return _page("Privacy Policy", PRIVACY_SECTIONS, PRIVACY_PHONE)
