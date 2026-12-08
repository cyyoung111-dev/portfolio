# KODEX: reuse valid NH token, owner-only read-only candidate

The approved one-shot workflow in #1614 detected an existing valid token and
did not issue a new one or call the quote endpoint. This review candidate
can instead use the existing valid token inside the owner project without
exposing or copying the bearer. It is bound to the owner, project, exact
18-date digest and the single KRX regular-session daily quote request for
102970. An unknown or expired token (or an HTTP rejection) stops without
modifying cache/properties or requesting a replacement.

No web handler, menu, trigger, deployment route, production script file,
account/order client, spreadsheet writer, or saved prices are included.
The fragment requires separate private binding review before any real
operation. Do not change the operating HEAD while still used by automatic
writers. A quote read, including a match for the one stored KRX reference,
does not itself authorize any historical write.
