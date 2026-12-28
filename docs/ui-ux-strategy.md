# UI/UX: Imbabura en Vivo

## Operator priorities
- Keep clock and score controls prominent. Open statistics on demand.
- Distinguish prepared graphics from the OBS program output. Emitting a graphic is an explicit action.
- Preserve tournament selection, link management and logout on mobile through the More menu.
- Label token rotation as regeneration: it invalidates the previous link.
- Report connection failures and the timestamp of the received state without promising synchronization.

## Color
- White: main action. Red: on air or destructive. Green: preview or ready. Amber: attention and keyboard focus.
- The console, the workspace, login and the remote control share `components/console/tokens.css`. Event colors appear only in graphics and their samples.

## Responsive layout
- Desktop: Control en vivo keeps monitors, score, keys and Emitir in place, with a task panel on the right. See [ux-consola-movil.md](ux-consola-movil.md).
- Tablet and windows under 1000 x 501px: the phone console with wider monitors and six keys per row.
- Mobile: Control en vivo shows one task per screen, in portrait and landscape. Other sections use WorkspaceShell: sidebar on a computer, bottom navigation and the More menu under 760px. Controls are at least 44px high.
- Statistics use separate labels and two team columns on mobile.
- OBS retains its 1920 x 1080 canvas. Preview containers use ResizeObserver to scale the canvas to the available width.

## Verification
- Component tests cover menu access and connection failure feedback.
- Run the production frontend build after changes.
- Visual acceptance still requires desktop, tablet and phone checks: 1440, 1024, 768, 390 and 320px widths, long tournament/team names, statistics, dialogs and keyboard navigation.
- Verify actual OBS rendering with a configured backend before broadcasting.
