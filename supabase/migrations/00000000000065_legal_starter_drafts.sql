-- 0065: editable STARTER drafts of the ten legal documents (version 2, NOT published).
-- Each begins with a banner saying it is a starter draft; [bracketed] items are for the owner and a lawyer to complete.
-- Nothing here is published: public /legal pages keep showing "Being finalized" until the owner publishes a version from /owner/content.
-- Idempotent: only inserts when version 2 does not exist yet.

insert into public.site_content(key, version, content, published_at, material_change)
select 'terms_of_service', 2, 'STARTER DRAFT. Not legal advice. A qualified lawyer must review this and complete every [bracketed] item before it is published.

Terms of Service

These terms describe how you may use the Dalolx website and client area.

1. Who we are. [Company legal name], operating as Dalolx ("we", "us"), registered at [address].
2. Your account. Keep your sign-in details private. You are responsible for what happens under your account. Tell us promptly if you think someone else has used it.
3. What we provide. Dalolx designs and builds software. Each project is governed by its own quote and contract; where those differ from these terms, the contract for that project applies.
4. Acceptable use. Use the site lawfully. Do not try to break, probe or overload it, and do not upload anything you have no right to share. The Acceptable Use Policy has the details.
5. Our content. The site, its design and our own materials belong to us or our licensors. Work we build for you is covered by the IP ownership terms in your contract.
6. Changes and suspension. We may update these terms; the version you accepted stays on record. We may suspend an account that breaks these terms.
7. Liability. [Describe limits of liability as advised by your lawyer.]
8. Governing law. [Governing law and where disputes are handled.]
9. Contact. [Contact email].', null, false
where not exists (select 1 from public.site_content where key='terms_of_service' and version=2)
  and exists (select 1 from public.site_content where key='terms_of_service' and version=1);

insert into public.site_content(key, version, content, published_at, material_change)
select 'privacy_policy', 2, 'STARTER DRAFT. Not legal advice. A qualified lawyer must review this and complete every [bracketed] item before it is published.

Privacy Policy

This policy explains what personal information Dalolx collects and why.

What we collect: your name, email and phone number; your organization''s details; the briefs, messages and files you send; payment proofs you upload; and basic technical data needed to keep the service secure (such as sign-in attempts).
Why: to create and run your account, deliver your project, verify payments, send notifications about your work, and keep the platform safe.
Who sees it: our team members who work on your project and the service providers that run our platform (hosting, email delivery, file storage). [List providers and countries.]
How long we keep it: [retention periods]. You can ask us to correct or delete your information, subject to records we must keep.
Your choices: you can update your profile and notification settings in the client area, and contact us to exercise your rights.
Security: access is limited by role, and files are stored with restricted access.
Contact: [privacy contact email]. Changes to this policy are versioned and announced when they are material.', null, false
where not exists (select 1 from public.site_content where key='privacy_policy' and version=2)
  and exists (select 1 from public.site_content where key='privacy_policy' and version=1);

insert into public.site_content(key, version, content, published_at, material_change)
select 'acceptable_use_policy', 2, 'STARTER DRAFT. Not legal advice. A qualified lawyer must review this and complete every [bracketed] item before it is published.

Acceptable Use Policy

Using Dalolx means agreeing not to:

- break the law or help anyone else do so;
- try to gain access to accounts, data or systems that are not yours;
- upload malware, or content that infringes someone else''s rights or is abusive;
- interfere with the platform or other people''s use of it, including automated scraping or load testing without written permission;
- misuse the messaging system to harass or spam.

We may remove content and suspend accounts that break these rules. If you see something that should not be here, tell us at [contact email].', null, false
where not exists (select 1 from public.site_content where key='acceptable_use_policy' and version=2)
  and exists (select 1 from public.site_content where key='acceptable_use_policy' and version=1);

insert into public.site_content(key, version, content, published_at, material_change)
select 'service_agreement', 2, 'STARTER DRAFT. Not legal advice. A qualified lawyer must review this and complete every [bracketed] item before it is published.

Service Agreement

This agreement sets out the general way Dalolx works with clients. Each project has its own quote and contract naming the scope, deliverables, milestones and price; those documents take priority.

How a project runs: you send a request; we review it; if it is a fit we send a quote; once you accept and sign the contract and the deposit is verified, work begins and is delivered in milestones you can review.
Your responsibilities: provide accurate information and timely feedback, pay invoices as agreed, and tell us about changes early.
Our responsibilities: deliver what the contract describes, keep you informed in the project page, and tell you promptly if scope or timing is at risk.
Changes: work outside the agreed scope is handled through the change process in the Scope Change Policy.
Ending a project: see the Refund and Cancellation Policy.
[Company legal name] — [address] — [contact email].', null, false
where not exists (select 1 from public.site_content where key='service_agreement' and version=2)
  and exists (select 1 from public.site_content where key='service_agreement' and version=1);

insert into public.site_content(key, version, content, published_at, material_change)
select 'payment_terms', 2, 'STARTER DRAFT. Not legal advice. A qualified lawyer must review this and complete every [bracketed] item before it is published.

Payment Terms

How payment works at Dalolx:

- The quote states the total, the deposit percentage and the currency. Work starts after the deposit is verified.
- Further amounts are invoiced per milestone, with a due date on each invoice.
- You pay outside the platform using one of the methods we list ([methods and account details, to be completed]) and then upload proof of payment in the client area.
- Our team checks the proof against our account and marks the payment verified or rejected. A rejection includes the reason, and you can submit again.
- Bank or network fees are [who pays].
- Late payments: [policy].
Questions about an invoice can be sent through Support in the client area.', null, false
where not exists (select 1 from public.site_content where key='payment_terms' and version=2)
  and exists (select 1 from public.site_content where key='payment_terms' and version=1);

insert into public.site_content(key, version, content, published_at, material_change)
select 'refund_cancellation_policy', 2, 'STARTER DRAFT. Not legal advice. A qualified lawyer must review this and complete every [bracketed] item before it is published.

Refund and Cancellation Policy

This policy explains what happens if a project stops early.

Cancelling before work starts: [terms].
Cancelling during a milestone: work already delivered and accepted is paid for; for work in progress, [terms].
Refunds: any refund is recorded against the original payment and approved by a founder. [Describe when refunds are available and how they are paid out.]
Disputes: if you disagree with a delivered milestone, raise a dispute from the project page and we will review it with you.
[Contact email].', null, false
where not exists (select 1 from public.site_content where key='refund_cancellation_policy' and version=2)
  and exists (select 1 from public.site_content where key='refund_cancellation_policy' and version=1);

insert into public.site_content(key, version, content, published_at, material_change)
select 'scope_change_policy', 2, 'STARTER DRAFT. Not legal advice. A qualified lawyer must review this and complete every [bracketed] item before it is published.

Scope Change Policy

Projects change. This is how we handle it.

1. You describe the change as a change request on the project page.
2. We reply with what it affects: scope, price and timing.
3. Nothing outside the original scope starts until you approve the change.
4. Approved changes are added to the project record and, where needed, to a revised quote.
Small corrections to agreed work are not changes; they are part of review on each milestone.', null, false
where not exists (select 1 from public.site_content where key='scope_change_policy' and version=2)
  and exists (select 1 from public.site_content where key='scope_change_policy' and version=1);

insert into public.site_content(key, version, content, published_at, material_change)
select 'ip_ownership_terms', 2, 'STARTER DRAFT. Not legal advice. A qualified lawyer must review this and complete every [bracketed] item before it is published.

IP Ownership Terms

Who owns what.

Your materials stay yours. You give us permission to use them only to deliver your project.
Work we build for you: [ownership and licence terms, including when ownership transfers, usually on final payment].
Our tools and know-how: components, libraries and methods we bring to the project and reuse remain ours, with a licence to you to use them as part of your delivered work.
Third-party and open-source components keep their own licences.
Portfolio: we only show your project publicly with your written consent.', null, false
where not exists (select 1 from public.site_content where key='ip_ownership_terms' and version=2)
  and exists (select 1 from public.site_content where key='ip_ownership_terms' and version=1);

insert into public.site_content(key, version, content, published_at, material_change)
select 'managed_service_terms', 2, 'STARTER DRAFT. Not legal advice. A qualified lawyer must review this and complete every [bracketed] item before it is published.

Managed Service Terms

These terms apply when Dalolx runs or maintains software for you after delivery (a "build and manage" project).

What is included: [monitoring, updates, support hours, response targets].
What is not included: [out-of-scope work, third-party costs].
Fees and billing: [amounts and billing cycle].
Access and security: we use the minimum access needed and record changes we make.
Ending the service: [notice period and handover of access and documentation].', null, false
where not exists (select 1 from public.site_content where key='managed_service_terms' and version=2)
  and exists (select 1 from public.site_content where key='managed_service_terms' and version=1);

insert into public.site_content(key, version, content, published_at, material_change)
select 'cybersecurity_testing_terms', 2, 'STARTER DRAFT. Not legal advice. A qualified lawyer must review this and complete every [bracketed] item before it is published.

Cybersecurity Testing Terms

We test security only on systems you own or have written authority to test.

Before we start, we agree in writing: which systems are in scope, the testing window, the methods allowed and a contact for emergencies.
We do not test anything outside that written scope, and we stop if you ask us to.
Findings are shared with you privately; we do not publish them without your consent.
You confirm that you have the authority to authorise testing of the systems you list, including any hosted by third parties.
[Liability and data-handling terms to be completed with legal advice].', null, false
where not exists (select 1 from public.site_content where key='cybersecurity_testing_terms' and version=2)
  and exists (select 1 from public.site_content where key='cybersecurity_testing_terms' and version=1);
