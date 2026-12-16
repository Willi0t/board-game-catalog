import { useLanguage } from '../../i18n/LanguageContext';
import { useState } from 'react';
import useBggBadge from '../../hooks/useBggBadge';

export default function BggBadge({ className }: { className?: string }) {
  const { t } = useLanguage();
  const badge = useBggBadge();
  const [failed, setFailed] = useState<string>();
  return (
    <a className={className} href="https://boardgamegeek.com/">
      {badge && badge !== failed ? (
        <img
          src={badge}
          alt={t('poweredByBgg')}
          onError={() => setFailed(badge)}
        />
      ) : (
        t('poweredByBgg')
      )}
    </a>
  );
}
