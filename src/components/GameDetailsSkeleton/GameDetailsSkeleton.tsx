import styles from './GameDetailsSkeleton.module.css';

// Best with · Difficulty · Interaction, Players · Play time · Year, Age.
const factCount = 7;
// Publisher · Designer.
const publicationCount = 2;
function Facts({ count }: { count: number }) {
  return Array.from({ length: count }, (_, index) => (
    <div key={index}>
      <div className={`${styles.block} ${styles.label}`} />
      <div className={`${styles.block} ${styles.value}`} />
    </div>
  ));
}

const textLines = ['96%', '100%', '88%', '93%', '64%'];

/**
 * The selected-game panel's outline while a collection loads, so the layout
 * keeps its shape. Hidden from assistive technology: the loading view's live
 * region reports the progress.
 */
export default function GameDetailsSkeleton({
  animated,
  leaving,
}: {
  animated: boolean;
  leaving: boolean;
}) {
  return (
    <div
      className={styles.skeleton}
      aria-hidden="true"
      data-animated={animated ? true : undefined}
      data-leaving={leaving ? true : undefined}
    >
      <div className={`${styles.block} ${styles.banner}`} />
      <div className={styles.content}>
        <div className={`${styles.block} ${styles.edition}`} />
        <div className={styles.titleRow}>
          <div className={`${styles.block} ${styles.title}`} />
          <div className={`${styles.block} ${styles.rating}`} />
        </div>
        <div className={styles.factPanel}>
          <div className={styles.facts}>
            <Facts count={factCount} />
          </div>
          <div className={`${styles.facts} ${styles.publication}`}>
            <Facts count={publicationCount} />
          </div>
        </div>
        <div className={styles.tabs}>
          <div className={`${styles.block} ${styles.tab}`} />
          <div className={`${styles.block} ${styles.tab}`} />
        </div>
        <div className={styles.text}>
          {textLines.map((width, index) => (
            <div
              key={index}
              className={`${styles.block} ${styles.line}`}
              style={{ width }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
