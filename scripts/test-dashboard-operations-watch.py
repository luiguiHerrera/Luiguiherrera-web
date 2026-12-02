"""Offline transition, notification and state-continuity regressions for the monitor."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('watch', Path(__file__).with_name('dashboard-operations-watch.py'))
watch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(watch)


class WatchTests(unittest.TestCase):
    def row(self, status, cause=None, name='sector-models'):
        return dict(process=name,status=status,cause=cause,expected='2026-12-01',visible='2026-11-25',impact='Private contact is required.',intervention=True)

    def test_disabled_workflow_without_artifacts_does_not_create_incident_on_first_activation(self):
        def read(path):
            if "/jobs?" in path: return b'{"jobs":[{"conclusion":"skipped"}]}'
            if path.endswith("/artifacts"): return b'{"artifacts":[]}'
            return b'{"workflow_runs":[{"id":1,"run_number":1,"status":"completed","conclusion":"success","event":"schedule"}]}'
        with patch.object(watch,'github',side_effect=read):
            self.assertEqual(watch.previous(2,'vercel-deployment'),(None,False))

    def test_missing_artifact_from_an_actual_run_is_an_operational_failure(self):
        def read(path):
            if "/jobs?" in path: return b'{"jobs":[{"conclusion":"failure"}]}'
            if path.endswith("/artifacts"): return b'{"artifacts":[]}'
            return b'{"workflow_runs":[{"id":1,"run_number":1,"status":"completed","conclusion":"failure","event":"schedule"}]}'
        with patch.object(watch,'github',side_effect=read):
            self.assertEqual(watch.previous(2,'vercel-deployment'),(None,True))

    def test_vx_incident_remains_independent_from_adjusted_risk(self):
        vx = self.row("RETAINED", "TRANSPORT", "cboe-vx")
        adjusted = self.row("UNCHANGED", name="historical-risk")
        incidents, events = watch.transitions({}, [vx, adjusted])
        self.assertEqual(list(incidents), ["cboe-vx"])
        self.assertEqual([event for event, _ in events], ["opened"])
        self.assertEqual(watch.transitions(incidents, [vx, adjusted]), (incidents, []))
        recovered, events = watch.transitions(incidents, [self.row("PUBLISHED", name="cboe-vx")])
        self.assertEqual(recovered, {})
        self.assertEqual([event for event, _ in events], ["recovered"])

    def test_sliding_date_does_not_repeat_alert(self):
        failed=self.row('RETAINED','QUOTA')
        state,events=watch.transitions({},[failed])
        self.assertEqual('opened',events[0][0])
        following=dict(failed,expected='2026-12-02')
        self.assertEqual(watch.transitions(state,[following]),(state,[]))

    def test_pending_and_running_do_not_recover_incident(self):
        state,_=watch.transitions({},[self.row('MISSED','NO_RECEIPT')])
        for status in ('PENDING_SOURCE','RUNNING'):
            self.assertEqual(watch.transitions(state,[self.row(status)]),(state,[]))
        empty,events=watch.transitions(state,[self.row('PUBLISHED')])
        self.assertFalse(empty)
        self.assertEqual('recovered',events[0][0])
        self.assertEqual(watch.transitions(empty,[self.row('PUBLISHED')]),({},[]))

    def test_material_change_and_simultaneous_recovery(self):
        state,_=watch.transitions({},[self.row('RETAINED','QUOTA'),self.row('FAILED','STORAGE','historical-risk')])
        state,events=watch.transitions(state,[self.row('RETAINED','AUTHORIZATION'),self.row('UNCHANGED',name='historical-risk')])
        self.assertEqual([e[0] for e in events],['changed','recovered'])
        self.assertEqual(list(state),['sector-models'])

    def test_private_or_unknown_categories_rejected(self):
        for row in [self.row('FAKE'),self.row('FAILED','https://invalid.test'),self.row('FAILED','AUTH','unknown'),
                    dict(self.row('PARTIAL','SOURCE'),affected=['token=private'])]:
            with self.assertRaises(ValueError):watch.transitions({},[row])

    def test_unreachable_observer_preserves_previous_incident_and_deduplicates_its_own(self):
        old,_=watch.transitions({},[self.row('FAILED','SOURCE')])
        with tempfile.TemporaryDirectory() as folder, patch.dict(watch.os.environ, {
            'RUNNER_TEMP':folder,'GITHUB_STEP_SUMMARY':folder+'/summary','GITHUB_RUN_ID':'20','GITHUB_RUN_NUMBER':'2',
            'MONITOR_DEFAULT_BRANCH':'vercel-deployment'}), patch.object(watch,'previous',return_value=({'incidents':old},False)), patch.object(watch,'fetch_report',side_effect=OSError):
            self.assertEqual(watch.execute(),1)
            saved=json.loads((Path(folder)/'web03-monitor/state.json').read_text())
            self.assertIn('sector-models',saved['incidents'])
            self.assertEqual(saved['incidents']['supervisor'][1],'PRODUCTION_REPORT_UNAVAILABLE')
            with patch.object(watch,'previous',return_value=(saved,False)):
                self.assertEqual(watch.execute(),0)

    def test_missing_previous_independent_run_is_detected_before_recovery(self):
        old={'incidents':{},'checkedAt':'2026-11-25T00:00:00Z'}
        with tempfile.TemporaryDirectory() as folder, patch.dict(watch.os.environ,{
            'RUNNER_TEMP':folder,'GITHUB_STEP_SUMMARY':folder+'/summary','GITHUB_RUN_ID':'21','GITHUB_RUN_NUMBER':'3',
            'MONITOR_DEFAULT_BRANCH':'vercel-deployment'}),patch.object(watch,'previous',return_value=(old,False)),patch.object(watch,'fetch_report',return_value=[self.row('UNCHANGED')]):
            self.assertEqual(watch.execute(),1)
            state=json.loads((Path(folder)/'web03-monitor/state.json').read_text())
            self.assertEqual(state['incidents']['supervisor'][1],'PREVIOUS_SCAN_MISSED')

if __name__ == '__main__':
    unittest.main()
