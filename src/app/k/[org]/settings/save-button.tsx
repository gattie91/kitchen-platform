"use client";
import { useFormStatus } from "react-dom";

export default function SaveButton() {
  const { pending } = useFormStatus();
  return <button className="p" disabled={pending}>{pending ? "Saving…" : "Save rules"}</button>;
}
