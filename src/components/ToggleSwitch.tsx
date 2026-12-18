interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  id?: string;
}

export function ToggleSwitch({ checked, onChange, label, disabled = false, id }: ToggleSwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-150 ${
        disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'
      } ${
        checked
          ? 'border-torch bg-torch'
          : 'border-hairline-strong bg-surface-raised hover:border-ink-subtle'
      }`}
    >
      <span
        aria-hidden="true"
        className={`inline-block h-5 w-5 rounded-full transition-transform duration-150 ${
          checked ? 'translate-x-6 bg-obsidian' : 'translate-x-1 bg-ink-muted'
        }`}
      />
    </button>
  );
}
