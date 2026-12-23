import { useCallback, useEffect, useState } from 'react';
import type { Job } from '../lib/job';
import { loadJobs, onJobsChanged } from '../lib/store';

/** The saved jobs, kept up to date with changes from this page, the popup and other boards. Null until the first read. */
export function useJobs(): Job[] | null {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const refresh = useCallback(() => {
    void loadJobs().then(setJobs);
  }, []);
  useEffect(() => {
    refresh();
    return onJobsChanged(refresh);
  }, [refresh]);
  return jobs;
}
