import type { ReactNode, Ref } from 'react';
import Icon from '../Icon/Icon';
import styles from './WelcomePanel.module.css';

export interface WelcomeFeature {
  label: string;
  text: string;
}

interface WelcomePanelProps {
  /** The image at the top; an <img> fills the banner on its own. */
  banner: ReactNode;
  bannerClassName?: string;
  closeLabel: string;
  onClose: () => void;
  title: string;
  titleId: string;
  /** Set to move focus to the heading, which then becomes focusable. */
  titleRef?: Ref<HTMLHeadingElement>;
  description: string;
  descriptionId: string;
  features: readonly WelcomeFeature[];
  className?: string;
  children: ReactNode;
}

/**
 * The compact start page of a dialog: an image with the close button, a
 * heading, a short introduction and a checklist, followed by the dialog's
 * own content. Put it in a <dialog> with the `dialog` class of
 * WelcomePanel.module.css, and use its `actions` and `primary` classes for the
 * buttons at the bottom.
 */
export default function WelcomePanel({
  banner,
  bannerClassName = '',
  closeLabel,
  onClose,
  title,
  titleId,
  titleRef,
  description,
  descriptionId,
  features,
  className = '',
  children,
}: WelcomePanelProps) {
  return (
    <div className={className}>
      <div className={`${styles.banner} ${bannerClassName}`}>
        {banner}
        <button type="button" onClick={onClose} aria-label={closeLabel}>
          <Icon name="close" size={18} />
        </button>
      </div>
      <div className={styles.body}>
        <h2 id={titleId} ref={titleRef} tabIndex={titleRef ? -1 : undefined}>
          {title}
        </h2>
        <p id={descriptionId}>{description}</p>
        <ul className={styles.features}>
          {features.map(({ label, text }) => (
            <li key={label}>
              <span aria-hidden="true">✓</span>
              <span>
                <strong>{label}</strong>
                {text}
              </span>
            </li>
          ))}
        </ul>
        {children}
      </div>
    </div>
  );
}
