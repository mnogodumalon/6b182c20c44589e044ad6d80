// Generated from the plan — the page „probestunde-buchen“: its workings are the hook, its look the block list.
import { DesignedPage, type BlockDrawers } from '@/components/public/DesignedPage';
import { DesignedEntry } from '@/components/public/DesignedEntry';
import { DesignedDisplay } from '@/components/public/DesignedDisplay';
import { PAGE_BLOCKS } from '@/config/designs';
import { useProbestundeBuchenPage } from '@/lib/journey/pages/ProbestundeBuchen';

// the drawers of the block types this page has — nothing else is loaded with it
const DRAW = { entry: DesignedEntry, display: DesignedDisplay } as unknown as BlockDrawers;

export default function ProbestundeBuchen() {
  return <DesignedPage slug="probestunde-buchen" blocks={PAGE_BLOCKS['probestunde-buchen']} page={useProbestundeBuchenPage()} draw={DRAW} />;
}
