"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

type EditorialImageProps = {
  src: string;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
};

function canOptimize(src: string) {
  if (src.startsWith("/") && !src.startsWith("//")) return true;
  try {
    const url = new URL(src);
    return url.protocol === "https:" && !url.port &&
      (url.hostname === "images.unsplash.com" || url.hostname.endsWith(".supabase.co"));
  } catch {
    return false;
  }
}

export function EditorialImage({ src, alt, sizes, className, priority = false }: EditorialImageProps) {
  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      loading={priority ? undefined : "eager"}
      fetchPriority={priority ? "high" : "low"}
      unoptimized={!canOptimize(src)}
      className={className}
    />
  );
}

export function DeferredEditorialImage(props: Omit<EditorialImageProps, "priority">) {
  const frame = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!frame.current) return;
    if (!("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={frame} className="absolute inset-0">
      {visible && <EditorialImage {...props} />}
    </div>
  );
}
