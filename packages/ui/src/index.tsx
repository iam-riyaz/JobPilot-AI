import type { ComponentProps, ReactNode } from "react";
export function Button({
  className = "",
  type = "button",
  ...props
}: ComponentProps<"button">) {
  return <button type={type} className={"btn " + className} {...props} />;
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      {label}
      {children}
    </label>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="empty">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
export function Skeleton() {
  return (
    <div className="skeleton" role="status">
      <span className="sr-only">Loading page</span>
      <i />
      <i />
      <i />
    </div>
  );
}
export function ErrorState({ message }: { message: string }) {
  return (
    <div role="alert" className="error">
      {message}
    </div>
  );
}
