import { useLanguage } from '../../i18n/LanguageContext';
import { useEffect, useState } from 'react';

export default function BggBadge({ className }: { className?: string }) {
  const { t } = useLanguage();
  const [badge, setBadge] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/catalog-bgg?badge=1', { signal: controller.signal })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (
          !controller.signal.aborted &&
          typeof data?.badge === 'string' &&
          data.badge.startsWith('https://')
        )
          setBadge(data.badge);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return (
    <a className={className} href="https://boardgamegeek.com/">
      {badge ? (
        <img
          src={badge}
          alt={t('poweredByBgg')}
          onError={() => setBadge(undefined)}
        />
      ) : (
        t('poweredByBgg')
      )}
    </a>
  );
}
