"use client";

import { useEffect } from "react";
export default function AdminIndex() {
  useEffect(() => {
    window.location.replace(`${window.location.pathname.replace(/\/$/, "")}/dashboard`);
  }, []);
  return null;
}
