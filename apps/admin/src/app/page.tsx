"use client";

import { useEffect } from "react";

export default function AdminIndex() {
  useEffect(() => {
    window.location.replace("/dashboard");
  }, []);
  return null;
}
