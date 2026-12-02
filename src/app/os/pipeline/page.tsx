import { redirect } from 'next/navigation';

/** The old deals board is replaced by the Cases board, which runs on the editable playbook. */
export default function PipelineRedirect() {
  redirect('/os/cases');
}
