# AI-Driven Attacks: What 512 Stops, What It Limits, and Why North Korea Doesn't Change That

## Status

Position paper for CTOs, CISOs and technology executives. Companion to `THREAT_MODEL.md` (this section), `512-interface/ARCHITECTURE/threat-model.md` and `512-interface/PROTOCOL/fail-open.md`.

Adjusted 2026-11-25 against the record of building and running VEX — the first production system on 512/CVS — where several of this paper's mechanisms were tested live at machine speed. The adjustments are marked where they change the argument: who signs what, what "approve each time" can mean at machine speed, and why the action vocabulary itself carries no bulk act.

---

## The Real Question Is "Could We Have Stopped It?"

On November 17, 2026, an attacker got into Bell Canada's systems. Bell called the attacker "agentic," meaning AI tools were likely involved. The way in was a test copy (a "pre-production" environment) of Maximo, the system Bell uses to order and set up network connections for business customers. The attacker reached other systems too, and took business contact details, support ticket contents and network IP addresses.

Bell shut it down and warned its customers. When asked who did it, Bell said it doesn't know. It hasn't said how many customers were affected or how much data was taken.

Any executive reading that asks one question: could we have stopped this? Knowing afterward what happened is useful. Stopping it is what the security budget is for.

This paper answers that question. The short version:

- **512 stops actions that don't have a signed agreement behind them.** It doesn't need to recognise the attacker to do this.  
- **If an attacker tricks their way into a valid agreement, 512 limits them to what that agreement allows.**  
- **Whatever happens is recorded,** so you can prove exactly what was done.

It also takes on the two hardest objections: "an AI agent can lie," and "North Korea doesn't care if you catch them."

---

## Why Fast Attackers Beat "Detect and Respond"

Most security works like this: keep attackers out, and if one gets in, spot them and react. That second part assumes the attacker is slow enough to catch.

AI tools remove that assumption. An AI-assisted attacker doesn't get tired, doesn't stop at night, and can map a network and pull data in hours instead of weeks. By the time the alarm goes off, the data is gone. That's what Bell's notice describes: the attack was contained, but only after the data had left.

Reacting faster doesn't fix this. What fixes it is checking *before* the action happens instead of after. If every important action has to pass a check first, the attacker's speed doesn't matter. A thousand refused requests a second is still nothing taken.

That check is what 512 does. It doesn't watch from the side. It's the point where an action either goes ahead or doesn't.

---

## What 512 Prevents: Actions Without a Signed Agreement

512 has one rule: **no agreement, no action.**

An "agreement" here means a document that a real person has signed, which says what's allowed: what kind of data, how much, where it can go, how often. The document is hashed (a unique fingerprint), so any change to it is obvious.

Four things make this work against attackers.

**The default answer is no.** 512 doesn't try to work out whether a request looks suspicious. It asks one thing: is there a signed agreement that covers this? An attacker's AI agent that gets into the network has no agreement, so every important action it tries is refused. No threat lists, no behaviour models, no need to know who the attacker is.

**AI agents can't create agreements.** Only a person can make or change an agreement, and they do it once, beforehand — not in the middle of the action. In the system as built, the keys themselves are held by the systems, never handled by the person; what binds a key to a person is a fingerprint both sides have confirmed. An agent's own acts are signed with the agent's key — and that signature only counts because a person registered that key to themselves in advance. An attacker who controls software can sign all the requests they like. A signature from a key no person has bound is worth nothing: it proves someone holds a key, not that anyone stands behind it. And no software, however capable, can create the permission in the first place.

**Limits are set on things 512 can measure.** An agreement says "up to 50 records a day, contact fields only, to this one company's domain." 512 checks the actual request against those numbers. Even if an attacker hijacks a real user's session, they can't go beyond what that user's agreement allows. A bulk download of thousands of customer records to an unknown address is refused.

**Reading data counts, not just changing it.** The Bell attack was theft, not damage. If 512 only checked changes to data, it would have watched the data walk out. So pulling large amounts of data, or sending data outside the organisation, has to need an agreement too. In the system as built, this goes further: the list of actions itself contains no bulk act. One request moves one defined unit of data. There is no "download everything" for an agreement to allow, so theft at scale would need thousands of separate requests — each one checked, each one recorded, each one inside the caps — visible long before it is large.

In the vocabulary of the built system, the attacker's agent is *unbounded*: its authority has no written bound and its acts leave no reconstructable record. Unbounded actors cannot be bound, priced or reconstructed — so the gate does not deal with them at all.

In the Bell scenario, on a system behind 512: the attacker's agent asks Maximo for customer records. No agreement covers that agent, that amount or that destination. 512 says no. The refusal is logged, and CVS records it separately. Nothing leaves.

---

## The Catch: 512 Only Protects What's Behind It

Bell's attacker got in through a test environment. That's very common. Test and staging systems are built for convenience, often hold copies of real data, and usually skip the controls that protect the live system.

512 only checks the paths that go through it. If a system holds real customer data and doesn't sit behind 512, it isn't protected. So the most important rule in this paper is: **512 has to be the only way to reach the data.**

An agent — honest or hostile — takes the shortest path it is left. The test copy was the shortest path into Bell. Closing the other paths in the agreement, and proving they are closed, is most of the work.

The upside is that gaps are easy to spot. Every action that goes through 512 creates a record and a CVS receipt. A system full of customer data that produces no receipts is a gap you can see, not one you find out about after a breach.

Two simple rules follow. Test systems either use fake data or sit behind 512 like everything else. And you check coverage by looking at the receipts, not by taking someone's word for it.

Putting 512 on the live system and leaving the test copy open is like locking the front door and leaving a window open. In the Bell case, the attacker came in through the window.

---

## 512 Doesn't Judge Whether an Agent Is Telling the Truth, and It Doesn't Need To

The first objection is fair: 512 can't tell if an agent is lying. It doesn't read explanations or judge intentions. But it doesn't need to, because it never relies on what the agent says.

**"I'm authorised."** 512 doesn't take the agent's word for it. It checks for a valid signature — from a key a person has bound. No bound key, no action.

**"This agreement says I can."** 512 compares the agreement's fingerprint with the one it holds. Change one character and they don't match.

**"A person approved this."** Approval is a human act, recorded against a key bound to that person. An agent can claim it but can't produce the proof.

Two kinds of lie do get through, and it's better to say so plainly.

**Lies about the reason.** If an agreement allows exports for audits, an agent can say "this is for an audit" and 512 will let it through, within the limits. 512 checks that the action is covered, not that the reason is true.

**Lies in labels.** If an agreement allows "non-sensitive" records and the agent labels sensitive records as non-sensitive, the label wins.

The fix for both is the same: write agreements only in terms 512 can measure. "For legitimate audit purposes" can't be checked. "50 records a day, contact fields only, to the customer's own domain" can be checked on every request. The tighter the agreement, the less a lie gets you.

And a lie that gets through still leaves a trail. Every action is tied to a specific agreement, a specific key and a specific time. If there's a dispute, you can show which key signed for it.

512 doesn't get rid of bad actors. It gets rid of actions nobody can account for.

---

## "The Damage Is Done." Yes, but It's Limited

The next objection: if a lie gets through, the damage is done. That's true. No security control gets harm down to zero. Seatbelts don't stop crashes, and spending limits don't stop every bad payment. The question is whether the damage is limited and provable, or unlimited and unknown.

512 limits it in three ways.

**You know the worst case before anything happens.** An attacker who fools 512 gets what the agreement allows and nothing more. If the limit is 50 records to one domain, that's the worst case. Without 512, the worst case is whatever the attacker can reach, and you find out the number later, if ever.

**Actions you can't undo are fenced off in advance.** Moving money, deleting data, sending data outside the company, changing network settings, or changing a system's own rules are either left out of the agreement entirely or held under tight caps the person set beforehand. Anything that would break those bounds stops and escalates to a person — it does not proceed on the agent's say-so. At human speed that escalation can be an approval for each action. At machine speed it cannot: thousands of actions fit inside the time one approval would take, so the person does their work upstream — setting the bounds and the caps once — and the gate enforces them during, with the receipts answering after.

**You know exactly what happened.** After an incident, you know which agreements were used, which keys signed them and what was done. Customer notices are accurate, not guesses. Reports to regulators and insurers are based on evidence.

Every company carries some risk whatever it does. With 512, that risk has a ceiling and can be proven.

---

## North Korea Doesn't Care. 512 Still Works

This is the toughest objection. North Korea's hacking groups work under sanctions, can't be extradited, and their government has never admitted they exist. They don't care about being identified. So what good is a system built on accountability?

The objection is right about one thing. 512/CVS does four jobs:

1. **Refuse** actions with no agreement.  
2. **Limit** actions to what the agreement allows.  
3. **Identify** which key signed for each action.  
4. **Prove** what happened.

Only the deterrent effect of being identified depends on the attacker caring. The other three don't. A gate that refuses an unsigned request doesn't need the attacker to be afraid. It just needs the agreement to be missing.

Two real North Korean operations show how this plays out.

### Case One: Bybit, Where People Were Tricked Into Approving

In February 2025, North Korea's Lazarus Group stole about \$1.5 billion in cryptocurrency from the exchange Bybit. It was the largest crypto theft ever. The attackers didn't break any passwords or keys. They hacked a developer's computer at Safe, Bybit's wallet provider, and used it to show Bybit's staff what looked like a routine transfer. The staff approved it. What they actually signed gave the attackers control of the wallet.

This is exactly the "lie to the person" case. Every signature was real. Every approver was authorised. Requiring several people to approve, one of the strongest controls there is, worked exactly as designed and still handed over the money.

512 changes this because it checks what will actually run, not what people were shown on screen. A storage wallet's agreement would say: transfers only to approved company wallets, below a set amount, and no changes to the wallet's own rules. The Bybit transaction changed the wallet's rules. 512 refuses it however many people signed. The attackers fooled the people. They couldn't fool the check, because the check never looked at the screen.

### Case Two: Remote IT Workers, Where the Attacker Is the Employee

North Korea also gets its people hired at Western companies as remote IT workers. They use stolen identities and US helpers who run "laptop farms," so the workers look like they're logging in from the US. One scheme, sentenced in April 2026, used more than 80 stolen identities to get workers into more than 100 US companies, some with access to export-controlled defence data. In October 2026, the US Justice Department charged 14 people and raided more than 40 laptop farms in Texas. The FBI says these workers steal company data and use it for extortion.

Here the attacker doesn't need to fool anyone at the gate. They are the authorised person, with a real key from a real hiring process.

512 won't tell you a new hire is a North Korean agent. That's a hiring and identity-checking problem. What 512 does is tie every role to clear limits. A contract developer's agreement covers the code and systems that job needs. It doesn't cover bulk customer data, defence data outside their project, or sending data outside the company. When the worker tries to take data, the request is outside their limits and is refused. They're stuck with what the job allows, which is the risk the company already accepted when it created the role.

### What Still Works When the Attacker Doesn't Care

Against North Korea, deterrence is gone. Refusing, limiting and proving all still work.

Refusing works because 512 doesn't negotiate. Limiting works because the limits are set before the attacker shows up. Proving works because the proof was never for the attacker. It's for the victim: it shows exactly what was taken, for customer notices; it shows controls were in place, for regulators and insurers; and it separates the company's responsibility from the attacker's actions. A company that unknowingly paid a sanctioned regime's workers has a legal problem. One that can prove what those workers could and couldn't do is in a much stronger position.

State attackers make 512 more useful, not less. They're the best at getting past detection, the most patient at fooling people, and the least worried about consequences. Against that kind of attacker, the controls that hold are the ones that don't depend on the attacker at all.

---

## Quick Reference

| Attack | What 512 does | What CVS does |
| :---- | :---- | :---- |
| Outside agent with no agreement (Bell, on a protected system) | Refuses | Records the refusal |
| Agent signing with a key no person has bound | Refuses; a signature proves possession of a key, not a bound principal | Records the refusal |
| Route that skips 512 (an unprotected test system) | Nothing; it's outside 512 | Missing receipts show the gap |
| Agent lies about permission, the agreement, or a person's approval | Refuses; signature or fingerprint doesn't match | Records the refusal |
| Agent lies about the reason, under a valid agreement | Allows it, within the limits | Ties the action to the key and agreement |
| People tricked into approving a disguised action (Bybit) | Refuses if the action is outside the agreement's limits | Records the attempt |
| Insider working for a hostile state | Holds them to their role's limits | Records refused attempts |
| Attacker doesn't care about being identified | No change to refusing and limiting | Evidence protects the victim |

CVS only records. It never blocks anything and never takes part in the action. Stopping things is 512's job alone.

---

## What to Ask For

Five things turn this into real protection.

1. **512 is the only way in.** Every system with sensitive data (test, staging, analytics copies and backups included) sits behind 512 or holds no real data.  
2. **Reading data needs an agreement too.** Bulk downloads and sending data outside the company are checked the same way as changes.  
3. **Limits are written as things 512 can measure.** Type of data, amount, destination, frequency, type of action. Never "for legitimate purposes."  
4. **Actions you can't undo are fenced off in advance.** Moving money, deleting, sending data out, changing settings or changing a system's rules: excluded from agreements, or capped and escalated to a person — set by the person beforehand, not negotiated at the moment of the action.  
5. **Coverage is proven by receipts.** If a system with sensitive data produces no receipts, treat it as unprotected until it does.

A company that does these five things doesn't need to know who the attacker is to stop them, doesn't need the attacker to be afraid to limit them, and doesn't have to guess what was taken if something gets through.

---

## Closing

Bell and North Korea show the same weakness from two sides. At Bell, an attacker moved through an unprotected system faster than anyone could react, and the company still can't say who it was or exactly what was taken. In the North Korean cases, attackers fooled authorised people or became authorised people, beating controls that assume "authorised" means "trustworthy."

512 handles both by not trusting what anyone says. It doesn't ask if the request is honest, if the person is friendly, or if the attacker is worried about getting caught. It asks whether there's a signed agreement and whether this action fits inside it. That question gets the same answer at machine speed or human speed, whether the attacker is a criminal or a government.

512 doesn't prevent all harm. It blocks actions with no agreement behind them on every system it protects, limits every other action to what was agreed, and makes sure whatever happens can be proven.

---

## Sources

- BleepingComputer, "Bell Canada says 'agentic' hacker stole enterprise customer data" (November 2026): [https\://www\.bleepingcomputer.com/news/security/bell-canada-says-agentic-hacker-stole-enterprise-customer-data/](https://www.bleepingcomputer.com/news/security/bell-canada-says-agentic-hacker-stole-enterprise-customer-data/)  
- TechTarget, "FBI: Lazarus Group behind \$1.5 billion Bybit heist": [https\://www\.techtarget.com/searchsecurity/news/366619872/FBI-Lazarus-Group-behind-15-billion-ByBit-heist](https://www.techtarget.com/searchsecurity/news/366619872/FBI-Lazarus-Group-behind-15-billion-ByBit-heist)  
- The Hacker News, "Bybit hack traced to Safe{Wallet} supply chain attack": [https\://thehackernews.com/2025/02/bybit-hack-traced-to-safewallet-supply.html](https://thehackernews.com/2025/02/bybit-hack-traced-to-safewallet-supply.html)  
- Radio Free Asia, "North Korean hackers behind largest ever financial theft": [https\://rfa.org/english/korea/2025/02/27/north-korea-lazarus-bybit-cryptocurrency-theft/](https://rfa.org/english/korea/2025/02/27/north-korea-lazarus-bybit-cryptocurrency-theft/)  
- U.S. Department of Justice, coordinated actions against North Korean remote IT worker schemes: [https\://justice.gov/opa/pr/justice-department-announces-coordinated-actions-combat-north-korean-remote-it-worker](https://justice.gov/opa/pr/justice-department-announces-coordinated-actions-combat-north-korean-remote-it-worker)  
- National Law Review, "DOJ's Big Win in North Korean IT Worker Fraud Scheme" (April 2026): [https\://natlawreview.com/article/dojs-big-win-north-korean-it-worker-fraud-scheme](https://natlawreview.com/article/dojs-big-win-north-korean-it-worker-fraud-scheme)  
- The Hacker News, "U.S. shuts down over 40 laptop farms" (October 2026): [https\://thehackernews.com/2026/10/us-shuts-down-over-40-laptop-farms.html](https://thehackernews.com/2026/10/us-shuts-down-over-40-laptop-farms.html)
