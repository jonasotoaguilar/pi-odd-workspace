// The host half: the entry that makes Gentle Shell paint what the other entries register.
//
// Every other entry only DECLARES — the `Tools` page, the ODD sidebar section — into the shell API's
// v2 registry. A registration that no host arms is stored and reported, never drawn, and the installed
// Gentle Shell reads that registry itself in no place. Something has to load the bridge into the
// session, and this package no longer has a core entry to do it, so it is this entry's one job.
//
// The bridge is built for being armed by more than one plugin: it detects an older bridge so two of
// them never fight over a session, its registrations are idempotent per owner, and its teardown is safe
// from a second copy of the package. Another plugin that also ships this entry therefore costs nothing.
import { installSectionVisibilityOverride, shellApiExtension } from "pi-gentle-shell-api/bridge";

export default function shellBridge(pi: Parameters<typeof shellApiExtension>[0]): void {
  // `shellApiExtension` (0.1.0) never installs the reader that answers "is this sidebar section
  // visible?", and the rail drops every section that is not visible: without it a section with
  // `defaultVisible: false` is listed as `shown` on the Sections page and is never drawn. The package
  // documents installing that seam as the session entry's job (`bridge/index.ts`), and the call is
  // idempotent — a second one replaces the same answer — so it stays correct once the library does it.
  installSectionVisibilityOverride();
  shellApiExtension(pi);
}
