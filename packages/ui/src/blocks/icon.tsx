import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";

/**
 * A Font Awesome icon, sized to the text around it. Give a `label` when it stands on its own, so
 * screen readers can say it. Browse them at fontawesome.com/search?ic=free-collection
 */
export function Icon({ icon, label }: { icon: IconDefinition; label?: string }) {
  const [width, height, , , path] = icon.icon;
  return (
    <svg className="bg-icon" viewBox={`0 0 ${width} ${height}`} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      {label && <title>{label}</title>}
      <path d={typeof path === "string" ? path : path.join(" ")} fill="currentColor" />
    </svg>
  );
}
