# Independent confirmed installation package candidate

This is a deterministic local package builder and entry wrapper, not a deployment. It requires an explicit owner-controlled adapter and does not execute that adapter when packaging. The exact app identity, trusted admission/lease, target readiness, source and approval evidence, owner credentials and observation queue still need a reviewed real implementation. The candidate manifest uses owner-only web access and the three scoped APIs needed by the current AppData REST and trigger inventory paths; it deliberately does not grant Sheets access. Source ingestion and spreadsheet event registration need their own approved integration and scope verification. Do not mistake the manifest for a verified final operational scope set.

The wrapper maps exactly ten reviewed handlers and routes POST only through the existing operating entry parser; GET is rejected, and initial seed/recovery is only a private owner method. No client bypass, fallback to legacy, installation, trigger registration, or source data write. Package and inventory hashes describe bytes, not OAuth authorization or source truth. The actual adapter must be independently reviewed and the installed project, Cloud app, scopes, deployment and full-size provider readback verified before any production use.


## Operational handoff — 2026-12-13 KST

The independent owner app is now operating, rather than merely a staged installation candidate. This older package builder is still a **local candidate builder, not an export of the live app**. Its 14 core modules and supplied owner adapter must not be used to overwrite the deployed project's complete source. The active fixed web version and editable owner HEAD are different surfaces.

| Surface | Last verified evidence | Treatment |
| --- | --- | --- |
| Independent web v30 | [#7671692822](https://github.com/cyyoung111-dev/portfolio/issues/734#issuecomment-7671692822), [#7672282189](https://github.com/cyyoung111-dev/portfolio/issues/734#issuecomment-7672282189) | Keep published slot; PC and Android verified. |
| Owner editable Code.gs | [#7672047090](https://github.com/cyyoung111-dev/portfolio/issues/734#issuecomment-7672047090) and [#7674037954](https://github.com/cyyoung111-dev/portfolio/issues/734#issuecomment-7674037954) | Last reported exact SHA `07a9ae584c8b62135b6d028457fe77d45a14bb054a6266b0808e81c37778b6e6`. Preserve historical audit compatibility and current owner-only entry points. |
| OwnerCutover1680.gs | [#7671808040](https://github.com/cyyoung111-dev/portfolio/issues/734#issuecomment-7671808040) | Last reported SHA `b0cd19a6bbfd1a3ca7b08907fd4a27097af1c9dcd0366e3a064f893f42bb4316`; seed rebind behavior verified, not byte-identical to repository. Temporary exact-version exception was removed. |
| Repository integration lane | [#1684](https://github.com/cyyoung111-dev/portfolio/pull/1684), c74ebfe | CI-passed candidate; not a production release fingerprint. Do not infer installation from CI or branch membership. |
| Dividend collector / candidate / pointer binder | 3138d3e, 48e1bca, 22a49fe, c74ebfe; [#7673370360](https://github.com/cyyoung111-dev/portfolio/issues/734#issuecomment-7673370360), [#7673831339](https://github.com/cyyoung111-dev/portfolio/issues/734#issuecomment-7673831339) | Read-only official ETF reconciliation 21/21 completed, zero new/corrected/missing events in the tested window. Collector/binder code is not proof of an installed scheduled writer. |

### Source alignment before any future release

Use Issue #734's newest actual source inventory. Read the existing owner project source once, without changing it, and compare exact UTF-8 file hashes and only the relevant function bodies with the repository candidate. Reuse the already recorded file hashes if the current owner read matches them. Resolve these known differences before treating the repo as the deployed source:

- The actual seed rebind additionally checks the old and new control's fence receipt references; preserve that behavior.
- The actual historical dividend-independent publication audit uses a compatibility path based on `control()` because the installed Code.gs did not contain the repository's `controlSnapshot()`. Retain the exact live implementation until its source diff is available, and do not reconstruct the actual source from a summary.
- Do not copy the full owner source, credentials, project properties, private record IDs or financial inputs into Git. Record only non-sensitive source fragments/diffs and SHA evidence. Do not publish v30 again just to align the repository.
- Separate the already installed behavior from newer uninstalled dividend code. The temporary probes were removed; never restore them or the one-off version exception as permanent functions.
- Keep the existing #1684 lane; no blanket merge or old-project deployment. The old package candidate is historical/reference code, not evidence that its old installation instructions still apply to the live app.

Actual 12/14 market publication and calculation are separate operating evidence, not prerequisites for this read-only source alignment. If a live file cannot be accessed, mark its exact reconciliation as pending rather than reporting byte equality.
