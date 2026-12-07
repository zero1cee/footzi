import React from 'react';
import { Link, useInRouterContext } from 'react-router-dom';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

interface BreadcrumbProps {
  items: BreadcrumbItem[];
  className?: string;
}

/** Accessible breadcrumb trail that uses SPA Links inside Router and falls back to plain anchors otherwise. */
export const Breadcrumb: React.FC<BreadcrumbProps> = ({ items, className = '' }) => {
  const inRouter = useInRouterContext();

  return (
    <nav
      aria-label="Breadcrumb"
      className={`flex flex-wrap items-center gap-2 text-xs uppercase tracking-widest text-charcoal-400 ${className}`.trim()}
    >
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <React.Fragment key={`${item.label}-${idx}`}>
            {idx > 0 && <span aria-hidden="true">/</span>}
            {item.to && !isLast ? (
              inRouter ? (
                <Link to={item.to} className="hover:text-charcoal-900 transition-colors">
                  {item.label}
                </Link>
              ) : (
                <a href={item.to} className="hover:text-charcoal-900 transition-colors">
                  {item.label}
                </a>
              )
            ) : (
              <span className="text-charcoal-800 font-semibold truncate max-w-xs">{item.label}</span>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
};
