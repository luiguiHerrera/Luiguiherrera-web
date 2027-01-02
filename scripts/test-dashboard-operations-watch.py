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

    def inspect(self, row, old=None, day=1, spot=None, omit=None):
        class Clock(watch.dt.datetime):
            @classmethod
            def now(cls, tz=None):
                return cls(2027,1,day,18,49,tzinfo=tz)
        fixed = {name:self.row("UNCHANGED",name=name) for name in sorted(watch.PROCESS) if name != omit}
        fixed[row["process"]] = row
        report = dict(version=1,commit="d"*40,checkedAt=Clock.now(watch.dt.timezone.utc).isoformat(),
                      processes=list(fixed.values()))
        if spot:
            report["vixSpot"] = spot
        with tempfile.TemporaryDirectory() as folder, patch.dict(watch.os.environ, {
            'RUNNER_TEMP':folder,'GITHUB_STEP_SUMMARY':folder+'/summary','GITHUB_RUN_ID':'20','GITHUB_RUN_NUMBER':'2',
            'MONITOR_DEFAULT_BRANCH':'vercel-deployment','OPERATIONS_READ_SECRET':'test-only'}), patch.object(
            watch,'previous',return_value=(old,False)), patch.object(watch.dt,'datetime',Clock), patch.object(
            watch.urllib.request,'build_opener') as opener:
            response = opener.return_value.open.return_value.__enter__.return_value
            response.status = 200
            response.headers.get_content_type.return_value = "application/json"
            response.read.return_value = json.dumps(report).encode()
            result = watch.execute()
            self.assertEqual(opener.return_value.open.call_count,1)
            summary = (Path(folder)/'summary').read_text()
            state = json.loads((Path(folder)/'web03-monitor/state.json').read_text())
            return result,summary,state

    def test_persistent_incidents_remain_visible_with_age_without_reopening(self):
        held = self.row("RETAINED","AUTHORIZATION")
        prior,_ = watch.transitions({},[held])
        old = {"incidents":prior, "checkedAt":"2026-12-31T18:49:00Z"}
        result,summary,state = self.inspect(held,old)
        self.assertEqual(result,0)
        self.assertIn("observed since at least 2026-12-31 (1d)",summary)
        self.assertIn("visible 2026-11-25 (age 37d)",summary)
        result,summary,state = self.inspect(self.row("PENDING_SOURCE","NOT_DUE"),state,day=2)
        self.assertEqual(result,0)
        self.assertIn("OPEN RETAINED / AUTHORIZATION",summary)
        self.assertIn("(2d)",summary)
        self.assertIn("scan PENDING_SOURCE",summary)
        _,summary,state = self.inspect(self.row("PUBLISHED"),state,day=3)
        self.assertNotIn("OPEN RETAINED",summary)
        self.assertEqual(state["since"],{})

    def test_unavailable_page_does_not_hide_an_earlier_error_or_vehicle(self):
        row = dict(self.row("PARTIAL","STALE","capital-flows"),checks={
            "deliveryIssues":["PUBLIC_READ_UNAVAILABLE"], "producerStatus":"PARTIAL",
            "stages":{"sourceChecked":True,"acquired":False,"unknownExtra":"sensitive"},
            "openIncident":{"runId":"old","scheduledDate":"2026-12-28","status":"PARTIAL","cause":"STORAGE"},
            "vehicles":[{"id":"ewj","effectiveDate":"2026-12-23","status":"RETAINED","error":"TRANSPORT"},
                        {"id":"eth","effectiveDate":"2026-12-30","status":"RETAINED","error":"PARTIAL_SOURCE"}]})
        result,summary,state = self.inspect(row)
        self.assertEqual(result,1)
        for value in ["PARTIAL / STALE","PUBLIC_READ_UNAVAILABLE","unresolved receipt 2026-12-28 PARTIAL / STORAGE",
                      "sourceChecked=yes acquired=no validated=unknown",
                      "ewj 2026-12-23 RETAINED/TRANSPORT","eth 2026-12-30 RETAINED/PARTIAL_SOURCE"]:
            self.assertIn(value,summary)
        self.assertNotIn("sensitive",summary+str(state))
        for bad in [{"deliveryIssues":["url://example"]},{"vehicles":[{"id":"::warning::"}]}]:
            with self.assertRaises(ValueError):
                self.inspect(dict(row,checks=bad))

    def test_optional_spot_preserves_the_seven_process_contract(self):
        row = self.row("UNCHANGED")
        result,summary,_ = self.inspect(row)
        self.assertEqual(result,0)
        self.assertIn("VIX spot · UNVERIFIED",summary)
        result,_,state = self.inspect(row,omit="cboe-vx")
        self.assertEqual(result,1)
        self.assertIn("supervisor",state["incidents"])

    def test_watch_summary_keeps_vix_and_unchanged_incidents_separate(self):
        row = self.row("RETAINED","TRANSPORT","cboe-vx")
        prior,_ = watch.transitions({},[row])
        old = {"incidents":prior, "checkedAt":"2026-12-31T18:49:00Z"}
        spot = dict(status="BEHIND_CLOSE",gap=1,marketClose="2026-12-31",es="2026-12-30",en="2026-12-30")
        result,summary,state = self.inspect(row,old,spot=spot)
        self.assertEqual(result,0)
        self.assertIn("cboe-vx · OPEN RETAINED / TRANSPORT",summary)
        self.assertIn("VIX spot · BEHIND_CLOSE · ES 2026-12-30 · EN 2026-12-30",summary)
        self.assertEqual(state["incidents"],prior)
        self.assertNotIn("vixSpot",state)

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
