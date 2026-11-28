# THE 512 AGREEMENT — TEMPLATE LANGUAGE

## HEADER

**512 AGREEMENT**

⟦artifact_name⟧
Template ⟦template_version⟧ · Kernel ⟦pinned_kernel_version⟧

Status — one line, fixed by the record:
- Unwitnessed: "Unwitnessed declaration. Not a countersigned agreement."
- Witnessed: "Witnessed by ⟦witness_name⟧ · Receipt ⟦cvs_receipt_reference⟧"

Channel: ⟦channel_name⟧ · Account: ⟦account_name⟧
Declaration fingerprint: ⟦declaration_hash⟧

## THE PARTIES

This agreement is made by ⟦accountable_party⟧ (⟦entity.legal_type⟧,
⟦entity.jurisdiction⟧) for ⟦artifact_name⟧.
Those who may deal under it: ⟦terms.counterparty_class⟧.

## 1 · ACCOUNTABILITY

One named party stands behind this agreement and answers for it.
No one else is bound by it, and no one else may claim under it.

The offering: ⟦artifact_name⟧
The party who answers: ⟦accountable_party⟧
They act by right of: ⟦authority_basis⟧
Their name is checked by: ⟦identity_verification⟧

Kind of entity: ⟦entity.legal_type⟧
Land whose law holds them: ⟦entity.jurisdiction⟧
Registration number: ⟦entity.registration_number⟧
LEI: ⟦identity.lei⟧
DUNS: ⟦identity.duns⟧
Registered address: ⟦entity.registered_address⟧
The human who answers: ⟦entity.accountable_human⟧
Business licence: ⟦entity.business_license⟧
Chain of title, by fingerprint: ⟦rights.chain_of_title_hash⟧
Editorial policy, by fingerprint: ⟦content.editorial_policy_hash⟧
Corrections log: ⟦content.corrections_log⟧
Disputes over rights: ⟦rights.ip_disputes⟧

## 2 · PARTICIPATION

Only those who meet what is set out here may take part.
The door is the same for all who meet it.

Who may come in: ⟦access⟧
Proof of name asked for: ⟦access.identity_requirement⟧
Lands shut out: ⟦access.geographic_restrictions⟧
Word on a request comes within: ⟦access.approval_sla⟧
Screening against sanctions lists: ⟦access.sanctions_screening⟧

## 3 · EXIT

Either side may leave. Leaving must be clean: word given in time,
and the record of what was done stays whole.

How to leave: ⟦exit_notice⟧
The way out for the other side: ⟦counterparty_exit_path⟧

Days of warning owed: ⟦exit.notice_period_days⟧
⟦fixed attestation — prior records, worksheet words, verbatim⟧

## 4 · TERMS

The terms are part of this agreement. The copy quoted in full below
is the copy that counts.

Those who may deal: ⟦terms.counterparty_class⟧
Fair dealing — the same terms for all: ⟦terms.equality⟧
The terms: version ⟦terms.version⟧, held at ⟦terms.reference_uri⟧.

## 5 · CHANGE NOTICE

This agreement does not change in silence. A change counts only when
word has been given ahead of time, in the way set out here.

How word of a change is given: ⟦change.notice_method⟧

What counts as a big change: ⟦change.material_definition⟧
Days of warning owed: ⟦change.notice_period_days⟧
The log of changes stands at: ⟦change.changelog_url⟧
⟦fixed attestation — versioning, worksheet words, verbatim⟧

## 6 · HUMAN ESCALATION

When the machines cannot settle a thing, a named human can be
reached — and in the time set out here.

Reach a human at: ⟦escalation_contact⟧

An answer comes within: ⟦support.response_sla⟧
Hours when help stands ready: ⟦support.coverage_hours⟧
Second name to reach: ⟦support.secondary_contact⟧
The state of the service stands at: ⟦support.status_page_url⟧
⟦fixed attestation — failure behaviour, worksheet words, verbatim⟧

## 7 · BINDING

⟦consent_text — the exact words agreed at bind time, verbatim⟧

Bound by: ⟦consented_by⟧
Bound at: ⟦consented_at⟧

**What is not stated here is not promised.**

## THE TERMS — EXACT TEXT

⟦terms exact text — quoted byte-for-byte; this is the text the
terms fingerprint covers⟧

## RETURN RECEIPT

Declaration fingerprint: ⟦declaration_hash⟧
Terms fingerprint: ⟦terms_hash⟧
Bound at: ⟦bound_at⟧
Worksheet reference: ⟦worksheet_ref⟧
Kernel checksum: ⟦kernel_checksum⟧
Kernel version: ⟦pinned_kernel_version⟧

Footer, every page:
⟦channel_name⟧ · ⟦account_name⟧ · ⟦declaration fingerprint, short
form⟧ · Page ⟦n⟧ of ⟦m⟧
