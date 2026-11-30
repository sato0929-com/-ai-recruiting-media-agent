"use client";

import { useEffect, useState } from "react";

/**
 * iPhone でソフトウェアキーボードが開いたとき、画面下に固定した操作バーが隠れないよう、
 * キーボードの高さ(レイアウトビューポートと表示領域の差)を返す。
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const diff = window.innerHeight - (vv.height + vv.offsetTop);
      setInset(diff > 80 ? Math.round(diff) : 0);
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}
