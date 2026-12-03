"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

// One question per page load: the sidebar, the palette and every navigation share the answer.
// Keyed by the function asked, so a test that replaces it gets a fresh answer.
const answers = new WeakMap<object, Promise<boolean>>();

function ask(): Promise<boolean> {
  const providers = api.auth.providers;
  let answer = answers.get(providers);
  if (!answer) {
    answer = api.auth.providers().then(
      (found) => found.github,
      () => false,
    );
    answers.set(providers, answer);
  }
  return answer;
}

/** Whether this server has sign in with GitHub set up; false until it says so. */
export function useGithubAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void ask().then((found) => !cancelled && setAvailable(found));
    return () => {
      cancelled = true;
    };
  }, []);
  return available;
}
