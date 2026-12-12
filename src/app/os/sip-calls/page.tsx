import { redirect } from 'next/navigation';

/** Calling lives in the separate Inside app; keep old OS links and bookmarks working. */
export default function OsSipCallsRedirect() {
  redirect('/inside?view=phone');
}
