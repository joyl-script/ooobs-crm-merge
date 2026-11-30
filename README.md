# CRM + 1C merge without duplicates

Small service that fetches all pages from both sources, normalizes contacts, removes spam/invalid records, detects shared service contacts, merges the remaining records transitively, and returns the result as JSON.

## Live result

- GitHub Pages: https://joyl-script.github.io/ooobs-crm-merge/result.json
- Local/Node endpoint: `/result`

## Run

```bash
npm start
# GET http://localhost:3000/result
```

The token is read from `OOOBS_TOKEN` (defaults to the task token), so it is not hardcoded in deployment secrets.

## Logic

- Fetch every page using `total_pages`, sending `X-Auth-Token`.
- Normalize phones to `+7XXXXXXXXXX`; drop invalid phones.
- Trim and lowercase emails; invalid emails are treated as absent.
- Drop CRM `status: "spam"` and records with neither a valid phone nor email.
- A contact is treated as a shared/service contact when it appears in 3+ records that are otherwise in 3+ separate connected components. Such contacts are excluded both from merging and from the final `phones`/`emails`.
- Merge transitively across both sources via the remaining phones/emails.
- Name is taken from the record with the freshest `updated_at`/`changed`.
- `amount` is the sum of all CRM `amount` and ERP `balance` values.
- `duplicates_merged` = valid records minus final clients.
- The result is deterministic, so repeated requests do not create duplicates.

## Answer for the form

- Service contacts: `+74951234567, info@bestcompany.ru`
- `unique_clients`: `16`
- `duplicates_merged`: `7`
- Explanation: `+74951234567` is a shared company phone used by four different employees with different emails; `info@bestcompany.ru` is a shared company email used by three different guests with different phones. I excluded both from merging and from the final contacts. I merged by the remaining phone/email graph transitively, summed CRM `amount` and ERP `balance`, and took the name from the freshest record. CRM spam and records without valid contacts were dropped before merging.
