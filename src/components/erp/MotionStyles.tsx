export default function MotionStyles() {
  return <style>{`
@media (prefers-reduced-motion: no-preference) {
  :root {
    --fmic-motion-ease: cubic-bezier(.22, 1, .36, 1);
    --fmic-motion-press: cubic-bezier(.2, .72, .28, 1);
    --fmic-drawer-offset: -20px;
  }
  [dir="rtl"] { --fmic-drawer-offset: 20px; }

  @keyframes fmic-motion-rise {
    from { opacity: 0; translate: 0 10px; }
    to { opacity: 1; translate: 0 0; }
  }
  @keyframes fmic-motion-fade {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  @keyframes fmic-motion-building {
    from { opacity: .25; scale: 1.045; }
    to { opacity: 1; scale: 1; }
  }
  @keyframes fmic-motion-drawer {
    from { opacity: 0; translate: var(--fmic-drawer-offset) 0; }
    to { opacity: 1; translate: 0 0; }
  }
  @keyframes fmic-motion-dialog {
    from { opacity: 0; translate: 0 12px; scale: .976; }
    to { opacity: 1; translate: 0 0; scale: 1; }
  }
  @keyframes fmic-motion-spin { to { rotate: 1turn; } }
  @keyframes fmic-motion-progress {
    from { opacity: 0; transform: translateX(calc(-1 * var(--fmic-motion-sweep))); }
    25% { opacity: 1; }
    75% { opacity: 1; }
    to { opacity: 0; transform: translateX(var(--fmic-motion-sweep)); }
  }

  .fmic-building-art {
    animation: fmic-motion-building 840ms var(--fmic-motion-ease) backwards;
  }
  .fmic-login-content > :is(.fmic-language, .fmic-login-icon, .fmic-sign-in-heading, .fmic-muted, .fmic-form) {
    animation: fmic-motion-rise 420ms var(--fmic-motion-ease) backwards;
    animation-delay: var(--fmic-motion-delay, 0ms);
  }
  .fmic-login-content > .fmic-login-icon { --fmic-motion-delay: 45ms; }
  .fmic-login-content > .fmic-sign-in-heading { --fmic-motion-delay: 85ms; }
  .fmic-login-content > .fmic-muted { --fmic-motion-delay: 120ms; }
  .fmic-login-content > .fmic-form { --fmic-motion-delay: 150ms; }
  .fmic-login-content > .fmic-form ~ .fmic-muted { --fmic-motion-delay: 175ms; }
  .fmic-login-content :is(.fmic-error, .fmic-notice) { animation: fmic-motion-fade 180ms ease-out backwards; }

  .fmic-workspace > .fmic-sidebar { animation: fmic-motion-fade 240ms ease-out backwards; }
  .fmic-workspace .fmic-topbar { animation: fmic-motion-fade 240ms ease-out backwards; }
  .fmic-enter { animation: fmic-motion-rise 340ms var(--fmic-motion-ease) backwards; }
  .fmic-enter > :is(.fmic-welcome, .fmic-panel, .fmic-filter),
  .fmic-enter > div > .fmic-panel {
    animation: fmic-motion-rise 310ms var(--fmic-motion-ease) backwards;
  }
  .fmic-enter > :nth-child(2 of .fmic-panel, .fmic-filter),
  .fmic-enter > div > .fmic-panel:nth-child(2) { animation-delay: 45ms; }
  .fmic-toast { animation: fmic-motion-rise 210ms var(--fmic-motion-ease) backwards; }
  .fmic-picker-options:not([hidden]) { animation: fmic-motion-rise 160ms var(--fmic-motion-ease) backwards; }

  .fmic-progress {
    --fmic-motion-sweep: 170%;
    position: absolute;
    inset-inline: 0;
    bottom: -1px;
    height: 2px;
    overflow: hidden;
    pointer-events: none;
  }
  [dir="rtl"] .fmic-progress { --fmic-motion-sweep: -170%; }
  .fmic-progress::before {
    content: "";
    display: block;
    width: 38%;
    height: 100%;
    margin-inline: auto;
    background: linear-gradient(90deg, transparent, #1aab96, transparent);
    animation: fmic-motion-progress 1150ms ease-in-out infinite;
  }

  .fmic-mobile-dialog[open] {
    animation: fmic-motion-drawer 290ms var(--fmic-motion-ease) backwards;
  }
  .fmic-dialog[open] {
    animation: fmic-motion-dialog 250ms var(--fmic-motion-ease) backwards;
  }
  :is(.fmic-mobile-dialog, .fmic-dialog)[open]::backdrop {
    animation: fmic-motion-fade 210ms ease-out backwards;
  }

  .fmic-motion-spinner { animation: fmic-motion-spin 750ms linear infinite; }
  :is(.fmic-primary, .fmic-secondary, .fmic-icon-button, .fmic-avatar, .fmic-nav-item) {
    transition: background-color 170ms ease, color 170ms ease, border-color 170ms ease,
      box-shadow 190ms ease, translate 190ms var(--fmic-motion-press), scale 150ms var(--fmic-motion-press);
  }
  :is(.fmic-primary, .fmic-secondary, .fmic-icon-button, .fmic-avatar, .fmic-nav-item):active:not(:disabled) {
    translate: 0 0;
    scale: .97;
  }
  .fmic-form :is(input, select, textarea) {
    transition: border-color 170ms ease, box-shadow 170ms ease;
  }
  .fmic-form :is(input, select, textarea):focus {
    box-shadow: 0 0 0 3px #087b721c;
  }

  @media (min-width: 901px) {
    .fmic-workspace { transition: grid-template-columns 260ms var(--fmic-motion-ease); }
  }
  @media (hover: hover) and (pointer: fine) {
    :is(.fmic-primary, .fmic-secondary, .fmic-icon-button, .fmic-avatar):hover:not(:disabled) {
      translate: 0 -1px;
      box-shadow: 0 4px 11px #1233451a;
    }
    .fmic-nav-item svg { transition: scale 170ms var(--fmic-motion-press); }
    .fmic-nav-item:hover svg { scale: 1.08; }
  }
}

@media (prefers-reduced-motion: reduce) {
  :is(.fmic-login, .fmic-workspace, .fmic-dialog),
  :is(.fmic-login, .fmic-workspace, .fmic-dialog) *,
  :is(.fmic-mobile-dialog, .fmic-dialog)::backdrop {
    animation: none !important;
    transition: none !important;
    scroll-behavior: auto !important;
  }
  :is(.fmic-login, .fmic-workspace) button { transform: none !important; scale: none !important; translate: none !important; }
}
`}</style>;
}
