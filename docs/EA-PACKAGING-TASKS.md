# EA desktop packaging tasks

Known Web-only limitations to resolve together when the desktop installer is assembled. Do not work around these with product-specific browser hacks.

## File actions

- Artifact chips must open recorded files through the desktop file channel (or a registered document-preview tab), not through an unregistered `dsh-resource://file/...` address.
- Plan document, template download, import/export, and generated deliverables must use the same native save/open path.
- The web build may retain a raw HTTP fallback for development, but that fallback is not the shipping contract.

## Acceptance

- A packaged build can open and save every recorded artifact, plan document, and imported/exported file.
- Missing or deleted files show an actionable error.
- Browser development remains functional without the desktop bridge.

## Related known issues

- The Web `dsh-resource://file` route currently has no registered tab type in the EA profile; this is a packaging/composition task, not an EA plan rule.
- Import, export, and download paths should be audited together with this item.
