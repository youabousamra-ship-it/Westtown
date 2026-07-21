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


TERMS_SECTIONS = [
    ("1. Acceptance of Terms", "Welcome to WJD Westtown (\u201cthe App\u201d). These Terms of Service (\u201cTerms\u201d) govern your access to and use of the WJD Westtown mobile application and related services.\n\nBy downloading, installing, accessing, or using the App, you agree to be bound by these Terms. If you do not agree, do not use the App."),
    ("2. About the App", "WJD Westtown is a business management application designed to assist Westtown Towing with daily operations, including cash call management, sales tracking, truck and equipment maintenance, employee scheduling and timekeeping, dispatch notes, vehicle records, customer information, business reporting, and operational management. The App is intended for authorized business use only."),
    ("3. Eligibility", "You must be at least 18 years old or otherwise authorized by Westtown Towing to use the App. You are responsible for ensuring that your use complies with all applicable laws and company policies."),
    ("4. User Accounts", "You are responsible for maintaining the confidentiality of your login credentials, must not share your account, and are responsible for all activity under your account. Notify your administrator immediately if you suspect unauthorized access. We reserve the right to suspend or terminate accounts for unauthorized use or violations of these Terms."),
    ("5. Acceptable Use", "You agree not to: use the App for unlawful purposes; access information without authorization; attempt to bypass security measures; upload malware; interfere with the App\u2019s operation; copy, reverse engineer, modify, or distribute the App except as permitted by law; or use the App in any manner that could damage Westtown Towing or its customers."),
    ("6. Company Data", "All business records, customer information, maintenance records, dispatch records, reports, and operational data entered into the App remain the property of Westtown Towing unless otherwise required by law. Users may not copy, disclose, or remove confidential company information without authorization."),
    ("7. Privacy", "Your use of the App is also governed by the WJD Westtown Privacy Policy. By using the App, you consent to the collection and use of information as described in the Privacy Policy."),
    ("8. Availability", "We strive to keep the App available at all times but do not guarantee uninterrupted service. The App may be unavailable due to maintenance, software updates, internet outages, technical failures, or security incidents."),
    ("9. Updates", "We may release updates that improve security, fix bugs, or add new features. Some updates may be required for continued use of the App."),
    ("10. Intellectual Property", "The App, including its software, logos, graphics, text, databases, and other content, is owned by or licensed to WJD Westtown and is protected by applicable intellectual property laws. No ownership rights are transferred to users."),
    ("11. Apple App Store Terms", "If you download the App from Apple\u2019s App Store, these Terms are between you and WJD Westtown, not Apple Inc. Apple is not responsible for the App or its content, has no maintenance/support obligation, and is not responsible for warranty, product liability, legal compliance, or IP infringement claims. To the maximum extent permitted by law, Apple shall have no liability arising from your use of the App. You represent that you are not located in an embargoed country or on any U.S. government restricted-parties list. Apple and its subsidiaries are third-party beneficiaries of these Terms and may enforce them."),
    ("12. Disclaimer of Warranties", "The App is provided on an \u201cAS IS\u201d and \u201cAS AVAILABLE\u201d basis. To the fullest extent permitted by law, WJD Westtown disclaims all warranties, express or implied, including merchantability, fitness for a particular purpose, non-infringement, accuracy, and uninterrupted availability."),
    ("13. Limitation of Liability", "To the maximum extent permitted by law, WJD Westtown and its owners, officers, employees, contractors, and affiliates shall not be liable for any indirect, incidental, special, consequential, or punitive damages arising from your use of the App. Our total liability shall not exceed the amount you paid, if any, for use of the App."),
    ("14. Indemnification", "You agree to indemnify and hold harmless WJD Westtown and its affiliates from claims, damages, losses, liabilities, and expenses arising out of your misuse of the App, your violation of these Terms, or your violation of applicable laws or the rights of others."),
    ("15. Termination", "We may suspend or terminate your access immediately if you violate these Terms, misuse the App, or no longer have authorization to use it. Upon termination, your right to use the App ends immediately."),
    ("16. Governing Law", "These Terms are governed by the laws of the State of Michigan, without regard to its conflict of law principles. Any legal disputes shall be resolved in the appropriate state or federal courts located in Michigan."),
    ("17. Severability", "If any provision of these Terms is found to be unenforceable, the remaining provisions will remain in full force and effect."),
    ("18. Entire Agreement", "These Terms, together with the Privacy Policy, constitute the entire agreement between you and WJD Westtown regarding the App."),
    ("19. Changes to These Terms", "We may update these Terms from time to time. Updated Terms become effective upon publication of the revised Effective Date. Continued use of the App after changes constitutes acceptance of the revised Terms."),
]


@router.get("/terms", response_class=HTMLResponse)
async def terms_of_service():
    return _page("Terms of Service", TERMS_SECTIONS, TERMS_PHONE)
