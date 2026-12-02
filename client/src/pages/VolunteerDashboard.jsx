import React, { useState, useEffect } from 'react';
import { apiFetch } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { ImpactBridgeLayout } from '../components/layout/ImpactBridgeLayout';
import {
  Award,
  Clock,
  CheckCircle,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';

export const VolunteerDashboard = () => {
  const { user } = useAuth();
  const [applications, setApplications] = useState([]);
  const [stats, setStats] = useState({ totalApplications: 0, confirmedActivities: 0, confirmedHours: 0 });
  const [selectedCert, setSelectedCert] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchApplications = async () => {
      try {
        const data = await apiFetch('/volunteers/my-applications');
        if (data.success) {
          setApplications(data.applications || []);
          setStats(data.stats);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    fetchApplications();
  }, []);

  const getStatusBadge = (status) => {
    switch (status) {
      case 'completed':
        return (
          <span className="bg-[#dcfce7] text-[#15803d] font-bold text-xs px-3 py-1 rounded-full inline-block">
            Completed
          </span>
        );
      case 'approved':
        return (
          <span className="bg-[#dbeafe] text-[#1d4ed8] font-bold text-xs px-3 py-1 rounded-full inline-block">
            Approved
          </span>
        );
      case 'rejected':
        return (
          <span className="bg-rose-100 text-rose-800 font-bold text-xs px-3 py-1 rounded-full inline-block">
            Not Selected
          </span>
        );
      default:
        return (
          <span className="bg-[#fef3c7] text-[#b45309] font-bold text-xs px-3 py-1 rounded-full inline-block">
            Under Review
          </span>
        );
    }
  };

  const confirmedHours = stats?.confirmedHours ?? (user?.hoursVolunteered ?? 0);
  const completedActivities = stats?.confirmedActivities ?? applications.filter((a) => a.status === 'completed' || a.status === 'attended').length;
  const totalApps = stats?.totalApplications ?? applications.length;

  return (
    <ImpactBridgeLayout title="Volunteer Hub">
      {/* 3 TOP STAT METRIC CARDS (Exact styling of Image 1) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Card 1: Confirmed Hours */}
        <div className="bg-white rounded-3xl p-7 shadow-[0_4px_25px_-4px_rgba(0,0,0,0.05)] border border-slate-100/80 relative overflow-hidden transition-all hover:shadow-[0_8px_30px_-4px_rgba(0,0,0,0.08)]">
          <div className="absolute -top-6 -right-6 w-28 h-28 rounded-full bg-blue-100/60 blur-xl pointer-events-none" />
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
            CONFIRMED SERVICE HOURS
          </p>
          <div className="flex items-baseline justify-between">
            <span className="text-4xl sm:text-5xl font-black text-slate-900 tracking-tight">
              {confirmedHours} <span className="text-xl text-slate-400 font-medium">hrs</span>
            </span>
            <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-sm">
              <Clock className="w-5 h-5 text-[#2563eb]" />
            </div>
          </div>
        </div>

        {/* Card 2: Initiatives Completed */}
        <div className="bg-white rounded-3xl p-7 shadow-[0_4px_25px_-4px_rgba(0,0,0,0.05)] border border-slate-100/80 relative overflow-hidden transition-all hover:shadow-[0_8px_30px_-4px_rgba(0,0,0,0.08)]">
          <div className="absolute -top-6 -right-6 w-28 h-28 rounded-full bg-amber-100/60 blur-xl pointer-events-none" />
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
            INITIATIVES COMPLETED
          </p>
          <div className="flex items-baseline justify-between">
            <span className="text-4xl sm:text-5xl font-black text-slate-900 tracking-tight">
              {completedActivities}
            </span>
            <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold text-sm">
              <CheckCircle className="w-5 h-5 text-amber-600" />
            </div>
          </div>
        </div>

        {/* Card 3: Total Applications */}
        <div className="bg-white rounded-3xl p-7 shadow-[0_4px_25px_-4px_rgba(0,0,0,0.05)] border border-slate-100/80 relative overflow-hidden transition-all hover:shadow-[0_8px_30px_-4px_rgba(0,0,0,0.08)]">
          <div className="absolute -top-6 -right-6 w-28 h-28 rounded-full bg-emerald-100/60 blur-xl pointer-events-none" />
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
            TOTAL APPLICATIONS
          </p>
          <div className="flex items-baseline justify-between">
            <span className="text-4xl sm:text-5xl font-black text-slate-900 tracking-tight">
              {totalApps}
            </span>
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-sm">
              <Award className="w-5 h-5 text-emerald-600" />
            </div>
          </div>
        </div>
      </div>

      {/* OVERVIEW TABLE (Matching Image 1 Table container) */}
      <div className="bg-white rounded-3xl shadow-[0_4px_25px_-4px_rgba(0,0,0,0.05)] border border-slate-100/80 overflow-hidden">
        <div className="p-6 sm:p-7 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight font-heading">
              Volunteer Applications & Shift Overview
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Verified community engagement, hours confirmation by NGOs, and service certificates.
            </p>
          </div>

          <Link
            to="/volunteers"
            className="bg-[#2563eb] hover:bg-blue-700 text-white font-bold text-xs px-4 py-2 rounded-xl transition shadow-xs inline-block shrink-0"
          >
            Find New Opportunities
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-wider bg-slate-50/50">
                <th className="py-4 px-6">OPPORTUNITY</th>
                <th className="py-4 px-6">ORGANIZATION</th>
                <th className="py-4 px-6 text-center">STATUS</th>
                <th className="py-4 px-6">HOURS</th>
                <th className="py-4 px-6">APPLIED DATE</th>
                <th className="py-4 px-6 text-right">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 text-xs">
                    Loading your service applications...
                  </td>
                </tr>
              ) : applications.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 text-xs">
                    No applications submitted yet.{' '}
                    <Link to="/volunteers" className="text-blue-600 font-bold hover:underline">
                      Discover verified volunteer drives
                    </Link>
                  </td>
                </tr>
              ) : (
                applications.map((app) => (
                  <tr key={app._id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-4 px-6 font-semibold text-slate-900 text-xs sm:text-sm">
                      {app.opportunity?.title || 'Community Outreach Drive'}
                    </td>
                    <td className="py-4 px-6 text-xs text-slate-600">
                      {app.opportunity?.organization?.name || 'GreenEarth Foundation'}
                    </td>
                    <td className="py-4 px-6 text-center">
                      {getStatusBadge(app.status)}
                    </td>
                    <td className="py-4 px-6 font-bold text-slate-800 text-xs font-heading">
                      {app.opportunity?.estimatedHours || 8} hrs
                    </td>
                    <td className="py-4 px-6 text-xs text-slate-500">
                      {new Date(app.createdAt).toLocaleDateString('en-IN')}
                    </td>
                    <td className="py-4 px-6 text-right">
                      {app.certificateIssued ? (
                        <button
                          onClick={() => setSelectedCert(app)}
                          className="bg-[#2563eb] hover:bg-blue-700 text-white font-bold text-xs px-4 py-1.5 rounded-lg transition cursor-pointer"
                        >
                          Certificate
                        </button>
                      ) : (
                        <span className="text-xs font-semibold text-slate-400">
                          {app.status === 'completed' ? 'Processing' : 'In Review'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Verified Community Service Certificate Modal */}
      {selectedCert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200">
            <div className="bg-slate-900 px-6 py-3.5 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                  Official Community Service Certificate
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  onClick={() => setSelectedCert(null)}
                  className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-8 space-y-6 text-center bg-gradient-to-b from-emerald-50/40 to-white">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold border border-emerald-200">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Verified Volunteer Service</span>
              </div>

              <div className="space-y-2">
                <p className="text-xs uppercase tracking-widest text-slate-400 font-bold">
                  Certificate of Appreciation
                </p>
                <h3 className="text-2xl font-extrabold text-slate-900 font-heading">
                  {user?.name || 'Volunteer Changemaker'}
                </h3>
                <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                  Has successfully completed{' '}
                  <strong className="text-emerald-700">{selectedCert.hoursLogged || 24} verified service hours</strong>{' '}
                  for <strong className="text-slate-900">{selectedCert.opportunity?.title}</strong> organized by{' '}
                  <strong className="text-slate-900">
                    {selectedCert.opportunity?.organization?.name || 'ImpactBridge Partner NGO'}
                  </strong>.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200 text-xs text-left">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Verified Hours</span>
                  <span className="font-bold text-slate-900">{selectedCert.hoursLogged || 24} Hours</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Confirmation Date</span>
                  <span className="font-bold text-slate-900">
                    {new Date(selectedCert.confirmedAt || selectedCert.createdAt).toLocaleDateString('en-IN')}
                  </span>
                </div>
              </div>

              {selectedCert.feedbackFromNGO && (
                <p className="text-xs italic text-slate-600 bg-white p-3 rounded-xl border border-slate-200">
                  “{selectedCert.feedbackFromNGO}”
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </ImpactBridgeLayout>
  );
};
