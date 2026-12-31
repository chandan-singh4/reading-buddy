/**
 * "Speak a thought", in the thumb's reach. A frosted pill over a fade, so the
 * last card scrolls under it rather than stopping at a hard edge.
 */

import { MicIcon } from './Icons.tsx'
import styles from './home.module.css'

export default function SpeakDock({ onSpeak }: { onSpeak: () => void }) {
  return (
    <div className={styles.dock}>
      <div className={styles.dockGlass}>
        <button type="button" className={styles.speak} onClick={onSpeak}>
          <MicIcon />
          Speak a thought
        </button>
      </div>
    </div>
  )
}
