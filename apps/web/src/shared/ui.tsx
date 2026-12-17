import { create } from "zustand";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import * as Dialog from "@radix-ui/react-dialog";
import { Moon, Sun, Search, X, Check, Menu } from "lucide-react";
import { Button } from "@jobpilot/ui";

const initial =
  localStorage.getItem("appearance") ??
  (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
document.documentElement.dataset.theme = initial;
export const useUI = create<{
  dark: boolean;
  collapsed: boolean;
  message: string;
}>(() => ({ dark: initial === "dark", collapsed: false, message: "" }));
export function toggleTheme() {
  const dark = !useUI.getState().dark;
  const mode = dark ? "dark" : "light";
  document.documentElement.dataset.theme = mode;
  localStorage.setItem("appearance", mode);
  useUI.setState({ dark });
}
export function ThemeButton() {
  const dark = useUI((s) => s.dark);
  return (
    <Button
      className="icon"
      onClick={toggleTheme}
      aria-label={dark ? "Use light theme" : "Use dark theme"}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}
let timer: number;
export function notify(message: string) {
  useUI.setState({ message });
  clearTimeout(timer);
  timer = window.setTimeout(() => useUI.setState({ message: "" }), 3100);
}
export function Notifications() {
  const message = useUI((s) => s.message);
  return (
    <div role="status">
      {message && (
        <div className="toast">
          <Check />
          {message}
        </div>
      )}
    </div>
  );
}
export function Brand() {
  return (
    <Link to="/" className="brand" aria-label="JobPilot AI home">
      <img src="/mark.svg" alt="" />
      <span>
        JobPilot <b>AI</b>
      </span>
    </Link>
  );
}
export function Modal({
  title,
  children,
  close,
  drawer = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  drawer?: boolean;
}) {
  const [trigger] = useState(() => document.activeElement);
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="shade" />
        <Dialog.Content
          className={"modal stack" + (drawer ? " drawer" : "")}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            const field = (event.target as HTMLElement).querySelector("input");
            if (field) {
              event.preventDefault();
              field.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (trigger instanceof HTMLElement && trigger.isConnected)
              trigger.focus();
          }}
        >
          <div className="between">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button className="icon" aria-label="Close">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function MobileNav({ children }: { children: ReactNode }) {
  const [open, set] = useState(false);
  return (
    <div className="mobile">
      <Button
        className="icon"
        aria-label="Open navigation"
        aria-expanded={open}
        onClick={() => set(true)}
      >
        <Menu />
      </Button>
      {open && (
        <Modal title="Navigation" drawer close={() => set(false)}>
          {children}
        </Modal>
      )}
    </div>
  );
}
export function Header({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <div className="between page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}
export function SearchBox({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change: (s: string) => void;
}) {
  return (
    <label className="search">
      <Search />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
export function Filter({
  label,
  options,
  value,
  change,
}: {
  label: string;
  options: readonly string[];
  value: string;
  change: (s: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => change(e.target.value)}
    >
      {options.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </select>
  );
}
