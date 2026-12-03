"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

/** Whether this server has sign in with GitHub set up; false until it says so. */
export function useGithubAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let cancelled = false;
    api.auth
      .providers()
      .then((providers) => !cancelled && setAvailable(providers.github))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return available;
}
