import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw, Wallet } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { adminApi } from '../../lib/api';
import { usePageTitle } from '../../lib/tracking/usePageTitle';
import { CompanyProfileView, ProfileHero, RepProfileView } from './AdminProfileViews';
import { rowTypeUserLabel } from './adminUserRowUtils';
import { InfoCard, SectionCard, formatDate } from './adminUiUtils';
import AdminAccountClosure, { DisabledAccountBanner } from './AdminAccountClosure';
import { companyNumbers, isAccountDisabled } from './accountClosureUtils';
import AccountOfferBadge from './AccountOfferBadge';
import { isTravelerAccount, isTravelerPassEnded, legacyTypeDetail, nomadVariantOf, showsAccountOffer, type AccountOffer } from './accountOfferUtils';
import NomadProfileCard, { type NomadProfile } from './NomadProfileCard';
import SignupJourneyCard from './SignupJourneyCard';
import RepJourneyCard from './RepJourneyCard';
import { buildRepJourney } from './repJourneyUtils';
import AdminClientSheet, { type ClientSheet } from './AdminClientSheet';
import type { SignupJourneySummary } from './signupJourneyUtils';

type UserDetail = {
  user: {
    _id: string;
    fullName: string;
    email: string;
    phone?: string;
    typeUser?: string | null;
    /** Type historique (« callcentre ») : commun à toute inscription téléphonie, ne dit pas l'offre. */
    product?: string | null;
    isVerified?: boolean;
    createdAt?: string;
    disabled?: boolean;
    disabledAt?: string | null;
    disabledReason?: string | null;
    disabledBy?: { name?: string | null } | null;
  };
  onboarding?: {
    display: string;
    statusLabel: string;
    phaseStatus: string;
  } | null;
  profile?: {
    type: 'rep' | 'company';
    agent?: Record<string, unknown> | null;
    company?: Record<string, unknown> | null;
    onboardingProgress?: Record<string, unknown> | null;
  } | null;
  financials?: { gigsCount?: number; phoneNumbers?: Array<{ phoneNumber?: string }> } | null;
  /** Offre réelle du compte (NOMAD / CLOUD + produit), lue par le serveur. */
  accountOffer?: AccountOffer | null;
  /** Profil NOMAD (société titulaire, profil « solo » du portail) quand l'offre est NOMAD. */
  nomadProfile?: NomadProfile | null;
  /** Parcours d'inscription (offre d'entrée, étapes datées) ; `recorded: false` pour un compte antérieur au suivi. */
  signupJourney?: SignupJourneySummary | null;
  /** Fiche client : coordonnées, adresse, numéros, facturation et soldes. */
  clientSheet?: ClientSheet | null;
};

export default function AdminUserDetailPage() {
  const { userId = '' } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(() => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    adminApi
      .userDetail(userId)
      .then((response) => setDetail(response.data))
      .catch(() => setError('Impossible de charger le détail utilisateur.'))
      .finally(() => setLoading(false));
  }, [userId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const heroName = detail
    ? detail.profile?.type === 'company'
      ? String(
          (detail.profile.company as Record<string, unknown> | undefined)?.name ||
            (detail.profile.company as Record<string, unknown> | undefined)?.companyName ||
            detail.user.fullName,
        )
      : detail.user.fullName
    : '';

  usePageTitle(
    !loading && detail ? `HARX — Admin · ${heroName}` : undefined,
    !loading && detail ? `Profil ${heroName} — back office HARX.` : undefined,
  );

  if (loading) {
    return <p className="text-violet-600/70 animate-pulse">Chargement du profil…</p>;
  }

  if (error || !detail) {
    return (
      <div className="space-y-4 admin-page">
        <Link to="/admin/users" className="admin-link">
          <ArrowLeft size={18} /> Retour
        </Link>
        <p className="text-red-500">{error}</p>
      </div>
    );
  }

  const profile = detail.profile;
  const isCompany = profile?.type === 'company';
  const isRep = profile?.type === 'rep';
  const company = isCompany ? (profile?.company as Record<string, any> | undefined) : undefined;
  const repAgent = isRep ? (profile?.agent as Record<string, any> | undefined) : undefined;
  const companyContact = company?.contact || {};
  const repJourney =
    detail.user.typeUser === 'rep'
      ? buildRepJourney({
          createdAt: detail.user.createdAt,
          isVerified: detail.user.isVerified,
          phone: detail.user.phone,
          journey: detail.signupJourney,
          progress: (repAgent?.onboardingProgress ?? null) as Parameters<typeof buildRepJourney>[0]['progress'],
        })
      : null;
  const photoUrl = isCompany
    ? (company?.logo as string | undefined)
    : repAgent?.personalInfo?.photo?.url || repAgent?.photo?.url || undefined;

  const showOffer = showsAccountOffer(detail.user.typeUser, detail.accountOffer);
  const isNomad = detail.accountOffer?.offer === 'nomad';
  // NOMAD (particulier) : jamais présenté comme un centre d'appels, même en détail technique.
  const technicalDetail = isNomad ? null : legacyTypeDetail(detail.user.typeUser, detail.user.product);

  const heroEmail = isCompany
    ? String(companyContact.email || company?.displayEmail || detail.user.email)
    : detail.user.email;

  return (
    <div className="space-y-6 admin-stagger">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <Link to="/admin/users" className="admin-link">
          <ArrowLeft size={18} /> Retour aux utilisateurs
        </Link>
        <div className="flex flex-wrap gap-2">
          {(isCompany || isRep) && (
            <Link
              to={
                isCompany
                  ? `/admin/ai-tokens?userId=${userId}`
                  : `/admin/wallet?userId=${userId}`
              }
              className="admin-btn-dark"
            >
              <Wallet size={16} /> {isCompany ? 'Consommation tokens AI' : 'Gérer wallet & finances'}
            </Link>
          )}
          {isCompany && (
            <Link to={`/admin/wallet?userId=${userId}`} className="admin-btn-secondary">
              Wallet entreprise
            </Link>
          )}
          <button
            type="button"
            onClick={loadDetail}
            className="admin-btn-secondary"
          >
            <RefreshCw size={16} /> Actualiser
          </button>
        </div>
      </div>

      <DisabledAccountBanner user={detail.user} onChanged={loadDetail} />

      <ProfileHero
        fullName={heroName}
        email={heroEmail}
        typeUser={isCompany ? 'company' : detail.user.typeUser}
        onboardingDisplay={detail.onboarding?.display}
        onboardingStatus={detail.onboarding?.statusLabel}
        photoUrl={photoUrl}
        accountDisabled={isAccountDisabled(detail.user)}
        offerBadge={!showOffer ? undefined : <AccountOfferBadge value={detail.accountOffer} size="md" />}
        journeyTag={repJourney && !repJourney.finished ? 'Inscription à finir' : undefined}
      />

      {isCompany && company ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <InfoCard label="Téléphone" value={companyContact.phone || company.displayPhone || '—'} />
            <InfoCard label="Industrie" value={company.industry || '—'} />
            <InfoCard label="Créée le" value={formatDate(company.createdAt as string)} />
            <InfoCard label="Company ID" value={String(company._id || '—')} />
          </div>

          <SectionCard title="Compte utilisateur lié" description="Identifiants de connexion plateforme (collection users).">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <InfoCard label="Email connexion" value={detail.user.email} />
              <InfoCard label="Téléphone compte" value={detail.user.phone || '—'} />
              <InfoCard label="Vérifié" value={detail.user.isVerified ? 'Oui' : 'Non'} />
              <InfoCard label="User ID" value={detail.user._id} />
              <InfoCard label="Phase onboarding" value={detail.onboarding?.display || '—'} />
              <InfoCard label="Statut onboarding" value={detail.onboarding?.statusLabel || '—'} />
            </div>
          </SectionCard>
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <InfoCard label="Téléphone" value={detail.user.phone || '—'} />
            <InfoCard label="Vérifié" value={detail.user.isVerified ? 'Oui' : 'Non'} />
            <InfoCard label="Créé le" value={formatDate(detail.user.createdAt)} />
            <InfoCard label="ID utilisateur" value={detail.user._id} />
          </div>

          {repJourney ? <RepJourneyCard {...repJourney} agent={repAgent ?? null} /> : null}

          <SectionCard title="Compte plateforme">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <InfoCard label="Email" value={detail.user.email} />
              {showOffer ? (
                <InfoCard label="Offre" value={<AccountOfferBadge value={detail.accountOffer} size="md" />} />
              ) : (
                <InfoCard label="Type de compte" value={rowTypeUserLabel(detail.user.typeUser, t)} />
              )}
              <InfoCard label="Phase onboarding" value={detail.onboarding?.display || '—'} />
              <InfoCard label="Statut onboarding" value={detail.onboarding?.statusLabel || '—'} />
            </div>
            {showOffer && technicalDetail ? (
              <p className="mt-3 text-[11px] text-slate-400" data-testid="legacy-type-detail">{technicalDetail}</p>
            ) : null}
          </SectionCard>
        </>
      )}

      {detail.user.typeUser !== 'admin' && detail.clientSheet ? <AdminClientSheet sheet={detail.clientSheet} /> : null}

      {detail.user.typeUser !== 'admin' && <SignupJourneyCard journey={detail.signupJourney} />}

      {detail.user.typeUser !== 'admin' && (
        <AdminAccountClosure
          user={detail.user}
          name={heroName}
          numbers={companyNumbers(detail.financials)}
          traveler={isTravelerAccount(detail.accountOffer)}
          travelerEnded={isTravelerPassEnded(detail.accountOffer)}
          onChanged={loadDetail}
          onDeleted={() => navigate('/admin/users', { replace: true })}
        />
      )}

      {isRep && profile?.agent && (
        <div id="profil-rep" className="scroll-mt-24">
          <RepProfileView agent={profile.agent as Record<string, any>} />
        </div>
      )}

      {isCompany && profile?.company && (
        <CompanyProfileView
          company={profile.company as Record<string, any>}
          onboardingProgress={profile.onboardingProgress}
          gigsCount={(profile.company as Record<string, any>).gigsCount as number | undefined}
        />
      )}

      {!isRep && !isCompany && isNomad && detail.nomadProfile ? (
        <NomadProfileCard profile={detail.nomadProfile} variant={nomadVariantOf(detail.accountOffer)} />
      ) : null}

      {/* Compte NOMAD sans profil lisible : pas de carte vide « Aucun profil ». */}
      {!isRep && !isCompany && !isNomad && (
        <SectionCard title="Profil métier">
          <p className="text-sm text-slate-500">Aucun profil company ou rep associé à ce compte.</p>
        </SectionCard>
      )}
    </div>
  );
}
