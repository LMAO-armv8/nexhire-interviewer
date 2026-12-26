# Design

## Storage stays as it is

Parts go straight from the browser to the private Google Cloud Storage bucket through signed links and are joined there. The key follows from interview and segment: `recordings/<interview>/<segment>/video`. The candidate follows from the interview. So neither is stored a second time.

## Decisions

- **The server decides what is complete.** `POST /interviews/:id/recording/segments/:segment/end` gets the size of each part and how long the browser recorded. It answers with the parts whose size in storage differs. Only when there are none does it join, check and close.
- **What is checked.** The joined file has the size of all its parts and the right type. For WebM the whole file is read once: its structure has to be intact and it has to be as long as the recording, within 3 seconds or 5 percent.
- **Joining does not destroy anything until it is closed.** A recruiter can look at what is there, and the next part still arrives. One caller joins at a time; after an error the next one can try at once, after a crash in 2 minutes.
- **A damaged file is closed too** when all parts arrived, because sending the same bytes again changes nothing. It is shown as incomplete.
- **Evaluation does not wait.** `finish` ends the interview and the call. The status of the recording is worked out from its own columns each time and is never stored, so it cannot disagree with them.
- **Two days for the rest.** The copy in the browser (IndexedDB) is deleted when the server confirms, when consent is withdrawn on this computer, or after 2 days at the next visit. Without IndexedDB, for example in some private windows, a recording works as before but does not survive a reload.
- **One page at a time.** Each segment has a Web Lock, so the dashboard never ends a segment that another tab still records.
- **Parts of 5 seconds** instead of 10, so a crash loses less. Up to 720 parts (one hour) and 10 segments.

## States

| Asked for | Here |
|---|---|
| Not started, recording | NOT_STARTED, RECORDING |
| Finalizing, uploading, processing | UPLOADING, for up to an hour after the interview |
| Uploaded, ready | READY, only after the check |
| Upload failed | FAILED when nothing arrived, INCOMPLETE when something can be played |
| Expired | DELETED, also after a withdrawal |

## Risks

- The copy is personal data on the candidate's computer. The lawyer who reviews the consent text has to see this.
- Reading each video once costs a few seconds of Cloud Run. Traffic inside the region is free.
