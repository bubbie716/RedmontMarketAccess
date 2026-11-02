import { cn } from "@/lib/utils";

const SIZE_CLASSES = {
  small: "size-6",
  medium: "size-7",
  large: "size-8",
} as const;

/** Shared theme-aware brand icon used in the site shell and page headers. */
export function BrandMark({
  size = "medium",
  className,
}: {
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("brand-mark-icon block shrink-0", SIZE_CLASSES[size], className)}
    >
      <path
        transform="translate(13 0) rotate(90 243 256)"
        d="M375.84 389.422C375.84 403.572 375.84 410.647 371.212 414.154C366.585 417.662 359.773 415.75 346.15 411.927L127.22 350.493C119.012 348.19 114.907 347.038 112.534 343.907C110.161 340.776 110.161 336.513 110.161 327.988V184.012C110.161 175.487 110.161 171.224 112.534 168.093C114.907 164.962 119.012 163.81 127.22 161.507L346.15 100.072C359.773 96.2495 366.585 94.338 371.212 97.8455C375.84 101.353 375.84 108.428 375.84 122.578V389.422ZM164.761 330.463L346.035 381.337V279.595L164.761 330.463ZM139.963 306.862L321.201 256L139.963 205.138V306.862ZM164.759 181.537L346.035 232.406V130.663L164.759 181.537Z"
        fill="currentColor"
      />
    </svg>
  );
}
