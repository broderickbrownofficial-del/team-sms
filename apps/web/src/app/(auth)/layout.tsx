"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useMotionPrefs } from "@sms/ui";
import { AuthBackdrop } from "@/components/auth/auth-backdrop";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-cloud-grey px-4 py-10">
      <AuthBackdrop />
      <motion.div
        className="relative z-10 w-full max-w-[760px]"
        initial={animate ? { opacity: 0, y: 18 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
      >
        {children}
      </motion.div>
    </div>
  );
}
