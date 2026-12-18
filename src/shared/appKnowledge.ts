export type AppTab = 'home' | 'calibrate' | 'settings' | 'search';

export type HelpDocKind = 'setting' | 'troubleshoot' | 'guide';

export type QuickActionId =
  | 'toggle-torch'
  | 'dark-standby'
  | 'enable-motion'
  | 'install-app'
  | 'screen-light';

export interface HelpDoc {
  id: string;
  kind: HelpDocKind;
  title: string;
  subtitle: string;
  targetTab: AppTab;
  settingId?: string;
  quickAction?: QuickActionId;
  quickActionLabel?: string;
  snippet: string;
  body: string;
}

export const APP_HELP_DOCS: HelpDoc[] = [
  {
    id: 'set-instant-torch',
    kind: 'setting',
    title: 'Instant Torch Standby (Fast ON/OFF)',
    subtitle: 'Settings · Speed & torch',
    targetTab: 'settings',
    settingId: 'setting-instant-torch',
    snippet: 'Keeps the rear LED flash link warm while Shake Flash is open so double-shake ON/OFF toggles in milliseconds.',
    body: 'Instant Torch Standby solves slow or late flashlight opening and delayed off/on switching. Turning on a phone LED from a cold start can take 400–1200 ms. With Instant Torch Standby enabled (default ON), Shake Flash pre-warms a tiny hardware link while open (and again on shake #1) and keeps it warm after turning off so toggling ON and OFF happens immediately. It releases automatically when you switch to another app.',
  },
  {
    id: 'set-sensitivity',
    kind: 'setting',
    title: 'Shake Sensitivity',
    subtitle: 'Settings · Double-shake timing',
    targetTab: 'settings',
    settingId: 'setting-sensitivity',
    snippet: 'Adjust how firmly you need to shake (1.4 g light to 3.6 g firm, default 2.2 g). Drag left to stop accidental triggers while walking.',
    body: 'Shake sensitivity threshold slider in g-force. Default is 2.2 g balanced. Dragging right makes the app more sensitive (lower g-force like 1.5 g) so lighter flicks turn on the flashlight. Dragging left makes it firmer (up to 3.6 g) to prevent accidental triggers when walking, jogging, or setting the phone down.',
  },
  {
    id: 'set-gesture-window',
    kind: 'setting',
    title: 'Double-Shake Window',
    subtitle: 'Settings · Double-shake timing',
    targetTab: 'settings',
    settingId: 'setting-gesture-window',
    snippet: 'Maximum gap allowed between shake #1 and shake #2 (300–850 ms, default 520 ms). Shake #2 triggers the flashlight with 0 ms delay.',
    body: 'Gesture window duration in milliseconds. Default 520 ms. If you wait longer than this between shake 1 and shake 2, the count resets so two unrelated bumps never toggle the flashlight. As soon as shake 2 lands inside the window, the flashlight switches ON or OFF immediately with zero wait.',
  },
  {
    id: 'set-cooldown',
    kind: 'setting',
    title: 'Post-Toggle Cooldown',
    subtitle: 'Settings · Double-shake timing',
    targetTab: 'settings',
    settingId: 'setting-cooldown',
    snippet: 'Short lockout after toggling (250–1800 ms, default 450 ms) so rebound movement or extra shakes never flip the light right back.',
    body: 'Cooldown timer after a double shake toggles the flashlight. Default 450 ms so you can double-shake again quickly to switch OFF, while blocking rebound spikes or a stray 3rd/4th shake right after toggling.',
  },
  {
    id: 'set-debounce',
    kind: 'setting',
    title: 'Debounce (Peak Slop)',
    subtitle: 'Settings · Double-shake timing',
    targetTab: 'settings',
    settingId: 'setting-debounce',
    snippet: 'Minimum gap between two counted peaks (80–260 ms, default 120 ms). Collapses one sharp wrist flick into a single shake.',
    body: 'Debounce slop filter in milliseconds. Default 120 ms. A single hard shake produces both an acceleration spike and a rebound spike; debounce collapses peaks closer than this gap into one single shake so a single bump never triggers the flashlight.',
  },
  {
    id: 'set-actions',
    kind: 'setting',
    title: 'Enable or Pause Double-Shake Flashlight',
    subtitle: 'Settings · Gesture & feedback',
    targetTab: 'settings',
    settingId: 'setting-actions',
    snippet: 'Turn double-shake flashlight detection ON or OFF. Two shakes turn the light ON; two more turn it OFF.',
    body: 'Double-Shake Flashlight is the single gesture in Shake Flash. When enabled, shaking twice turns the flashlight ON instantly and shaking twice again turns it OFF. Pause it anytime from the Shake Detect tile on the home screen or here in Settings.',
  },
  {
    id: 'set-screen-light',
    kind: 'setting',
    title: 'Screen Light Fallback and Tone',
    subtitle: 'Settings · Gesture & feedback',
    targetTab: 'settings',
    settingId: 'setting-screen-light',
    quickAction: 'screen-light',
    quickActionLabel: 'Open Screen Light',
    snippet: 'Turns the display into a bright Daylight or Warm lamp automatically when a device has no controllable rear LED flash.',
    body: 'Screen light fallback and color tone (Daylight white or Warm amber-tinted white). On devices without a rear LED torch or browsers that do not expose the torch API (such as laptops or iOS Safari), toggling the flashlight uses the bright full-screen lamp so you still have instant light.',
  },
  {
    id: 'set-auto-off',
    kind: 'setting',
    title: 'Flashlight Auto-Off Timer',
    subtitle: 'Settings · Gesture & feedback',
    targetTab: 'settings',
    settingId: 'setting-auto-off',
    snippet: 'Automatically switches off the flashlight after 1, 5, 10, or 30 minutes (or Never) to protect your battery.',
    body: 'Auto-off timer countdown for the rear LED flashlight and screen light. Default 10 minutes. Shows a live remaining countdown on the main screen and turns off cleanly when it reaches zero.',
  },
  {
    id: 'set-feedback',
    kind: 'setting',
    title: 'Haptic Vibration and Sound Cue',
    subtitle: 'Settings · Gesture & feedback',
    targetTab: 'settings',
    settingId: 'setting-feedback',
    snippet: 'Enable a crisp vibration pulse or subtle ON/OFF click sound when double shake toggles the flashlight.',
    body: 'Tactile vibration feedback via navigator.vibrate and an optional synthesized Web Audio click cue (higher tone for ON, lower tone for OFF) so you can confirm the toggle without looking at the screen.',
  },
  {
    id: 'set-battery',
    kind: 'setting',
    title: 'Battery-Friendly Mode, Keep Awake & Dark Standby',
    subtitle: 'Settings · Battery & screen',
    targetTab: 'settings',
    settingId: 'setting-battery',
    quickAction: 'dark-standby',
    quickActionLabel: 'Open Dark Standby',
    snippet: 'Battery-Friendly Mode trims sensor polling and sets a 90 s standby timeout. Keep Screen Awake and Dark Standby keep double-shake live.',
    body: 'Battery-Friendly Mode slightly lowers accelerometer frequency and releases idle torch standby after 90 seconds. Turning it off keeps the torch link warm continuously while open. Keep Screen Awake prevents the display from sleeping while visible, and Dark Standby blacks out the screen (turning OLED pixels off) while blocking accidental single taps.',
  },
  {
    id: 'set-permissions',
    kind: 'setting',
    title: 'Permissions and LED Hardware Status',
    subtitle: 'Settings · Permissions & device',
    targetTab: 'settings',
    settingId: 'setting-permissions',
    snippet: 'Check and grant Flashlight LED access (browser uses camera permission for the rear flash) and Motion Sensor permission.',
    body: 'Inspect real device permissions: Android Chrome exposes the rear LED flashlight through the browser camera permission. Shake Flash only uses it to turn the LED flash ON and OFF — there is no camera-launching feature. Motion Sensor permission enables the accelerometer (iPhone Safari asks on tap).',
  },
  {
    id: 'set-reset',
    kind: 'setting',
    title: 'Reset All Settings to Defaults',
    subtitle: 'Settings · Reset',
    targetTab: 'settings',
    settingId: 'setting-reset',
    snippet: 'Restores sensitivity (2.2 g), instant timing windows, Instant Torch Standby, timers, and switches back to defaults.',
    body: 'Reset all Shake Flash settings and preferences back to their original defaults if you changed sensitivity or timing too far and double shake stopped feeling right.',
  },
  {
    id: 'guide-dark-standby',
    kind: 'guide',
    title: 'Using Dark Standby to Keep Shake Live with a Black Screen',
    subtitle: 'Guide · Dark Standby',
    targetTab: 'home',
    quickAction: 'dark-standby',
    quickActionLabel: 'Enter Dark Standby',
    snippet: 'Blacks out the display (saving OLED battery) and ignores single pocket touches while keeping instant double-shake ready. Double-tap to wake.',
    body: 'Tap the Dark Standby tile on the home screen to turn the display completely black (#000000) with Screen Wake Lock active. On AMOLED/OLED phones pure black pixels stay off, single accidental touches are ignored, and double-shaking toggles the rear LED ON or OFF immediately. Double-tap anywhere to return to the app.',
  },
  {
    id: 'guide-install',
    kind: 'guide',
    title: 'How to Install Shake Flash on Your Home Screen',
    subtitle: 'Guide · Install as App',
    targetTab: 'home',
    quickAction: 'install-app',
    quickActionLabel: 'Install instructions',
    snippet: 'Install Shake Flash directly from Chrome or Safari so it launches full-screen with its own icon and works offline.',
    body: 'Install Shake Flash as a standalone app (PWA) on Android or iPhone. On Android Chrome, tap the Install button in the header or tap the browser menu (three dots) and choose Install app or Add to Home screen. On iPhone Safari, tap Share then Add to Home Screen. It launches full-screen without a browser bar and works offline.',
  },
  {
    id: 'guide-calibrate',
    kind: 'guide',
    title: 'How to Calibrate and Test Double-Shake Detection',
    subtitle: 'Guide · Live waveform',
    targetTab: 'calibrate',
    snippet: 'Open Test to watch real accelerometer spikes against the amber threshold line and send 1×, 2×, 3×, or 4× test bursts.',
    body: 'Use the Test screen to see your live g-force waveform while shaking your phone. Adjust Sensitivity until deliberate shakes clearly cross the dashed amber threshold line while normal movement stays below it. Run the built-in 8-point diagnostics anytime.',
  },
  {
    id: 'ts-torch-wont-turn-on',
    kind: 'troubleshoot',
    title: 'Flashlight LED Will Not Turn On',
    subtitle: 'Troubleshooting · Rear torch',
    targetTab: 'settings',
    settingId: 'setting-permissions',
    quickAction: 'toggle-torch',
    quickActionLabel: 'Try Flashlight',
    snippet: 'Allow Flashlight LED access (browser camera permission) in Android Chrome, close other apps holding the flash, or use Screen Light Fallback.',
    body: 'Troubleshooting when the rear LED flash does not turn on. 1) On Android Chrome, allow the camera permission because web browsers only expose the rear LED torch through that API. 2) Make sure another app is not currently using the rear flash/camera hardware. 3) iOS Safari and desktop browsers do not expose the rear LED torch API; enable Screen Light Fallback for an instant full-screen lamp. 4) Requires HTTPS (works on the hosted app link).',
  },
  {
    id: 'ts-shake-not-detected',
    kind: 'troubleshoot',
    title: 'Phone Shakes Are Not Being Detected',
    subtitle: 'Troubleshooting · Accelerometer',
    targetTab: 'calibrate',
    quickAction: 'enable-motion',
    quickActionLabel: 'Enable Motion Sensor',
    snippet: 'Turn on Shake Detect, grant motion sensor access (required on iPhone), keep the app open or in Dark Standby, and lower the g-force threshold.',
    body: 'Troubleshooting when shaking your phone does nothing. Verify Shake Detect is switched ON. On iPhone/iPad Safari, tap Enable on the Motion Sensor row. Make sure you shake twice within the Double-Shake Window (default 520 ms) — a single shake is ignored on purpose. Lower the sensitivity threshold in Settings or inspect your spike height on the Test graph. Desktop laptops normally lack an accelerometer.',
  },
  {
    id: 'ts-screen-off',
    kind: 'troubleshoot',
    title: 'Does Double Shake Work When the Phone Is Locked or Screen Off?',
    subtitle: 'Troubleshooting · Lock screen & standby',
    targetTab: 'settings',
    settingId: 'setting-battery',
    quickAction: 'dark-standby',
    quickActionLabel: 'Use Dark Standby',
    snippet: 'Web browsers suspend motion sensors once the power button locks the phone. Use Dark Standby to black out the screen while keeping double-shake live.',
    body: 'Hardware lock-screen limitation: Even when installed to your home screen as a standalone app (PWA), Android Chrome and iOS Safari strictly pause JavaScript and accelerometer events when you press the physical power button to lock or turn off the screen. To keep double-shake working with a dark screen right now, tap Dark Standby (pure black OLED screen + wake lock). True shake detection while the phone is hardware-locked requires installing the native Android APK (the companion Android project includes a foreground service, renewed partial wake lock, boot auto-start, and unrestricted battery prompt; compile it in Android Studio or via GitHub Actions).',
  },
  {
    id: 'ts-accidental',
    kind: 'troubleshoot',
    title: 'Flashlight Turns On Accidentally While Walking',
    subtitle: 'Troubleshooting · False triggers',
    targetTab: 'settings',
    settingId: 'setting-sensitivity',
    snippet: 'Move Shake Sensitivity toward Firm (2.8–3.4 g), shorten the Double-Shake Window to 400 ms, and raise Debounce to 150 ms.',
    body: 'To prevent accidental triggers while walking or carrying your phone, drag Shake Sensitivity left toward Firm (2.8 g to 3.6 g), shorten the Double-Shake Window to 380–420 ms, increase Debounce to 150 ms, and raise Cooldown to 700–1000 ms.',
  },
];
