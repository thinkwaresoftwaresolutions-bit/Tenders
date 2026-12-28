"use client";

import { useEffect } from "react";

/**
 * Prevents accidental value increments/decrements when scrolling over any
 * focused number input anywhere in the app while keeping page/table scroll intact.
 */
export function DisableNumberWheel() {
  useEffect(() => {
    const handleWheel = (e) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement &&
        target.type === "number" &&
        document.activeElement === target
      ) {
        target.blur();
      }
    };

    document.addEventListener("wheel", handleWheel, {
      passive: true,
      capture: true,
    });
    return () => {
      document.removeEventListener("wheel", handleWheel, { capture: true });
    };
  }, []);

  return null;
}
