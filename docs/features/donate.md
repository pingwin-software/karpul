# Donations

*Support Karpul* under *Help* (the *You* tab, or the dock) is a way to give to
whoever keeps the app running: an NBS IPS QR code that any Serbian bank's app
reads with *IPS skeniraj*, so no payment provider is involved and nothing about
a payment ever reaches Karpul.

**The account is a server setting.** `KARPUL_DONATE_ACCOUNT` is the dinar
account as people write it (`840-955845-10`) or in its 18 figures;
`KARPUL_DONATE_NAME` is the name it is held under, at most 70 characters, the
payee the payer's bank shows. `app/donate.py` writes the account out in 18
figures (the middle padded to 13) and checks its control digits (the whole
number is 1 modulo 97); with either setting missing, an account that fails the
check or a name the code cannot carry (a `|`), `GET /api/donate` (signed in)
answers `enabled: false` and the app shows no entry and no *What's new* about
it. Read per request, like the other knobs: a restart with the new `.env` is
enough. Tests: `tests/test_donate.py`.

**The code.** `lib/ips.ts` builds the text by the NBS's recommendations for a
code of kind PR: `K:PR|V:01|C:1|R:<18 figures>|N:<name>|I:RSD500,00|SF:289|S:Donacija za Karpul`,
tags in that order, no `|` at the end, no empty optional tag. The amount is
mandatory in an IPS code, so the sheet offers three (`AMOUNTS`, 200, 500 and
1000 dinars) and the code follows the choice; 289 is the payment code for a
cashless payment ordered by a person. `lib/qr.ts` draws it as one SVG path with
`qrcode-generator` (MIT), loaded only when the sheet opens, fed UTF-8 (the code's
`C:1`; the library's default would cut č to one byte), error correction M. The
code sits on a white card in either theme, since a scanner wants dark on light.
A phone cannot scan its own screen, so the account number is there to copy.
Tests: `ips.test.ts`.
