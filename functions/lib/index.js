"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkMedicationStockAlerts = void 0;
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const firebase_functions_1 = require("firebase-functions");
const nodemailer_1 = __importDefault(require("nodemailer"));
(0, app_1.initializeApp)();
const db = (0, firestore_1.getFirestore)();
function getIsoDay(date) {
    const day = date.getUTCDay();
    return day === 0 ? 7 : day; // 1 = Lundi ... 7 = Dimanche
}
function formatDateCH(date) {
    const dd = String(date.getUTCDate()).padStart(2, '0');
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = date.getUTCFullYear();
    return `${dd}.${mm}.${yyyy}`;
}
function isScheduledOnDate(med, targetUtc, startDateStr) {
    if (!med.active || med.en_reserve || med.frequence === 'si_besoin')
        return false;
    if (startDateStr && /^\d{4}-\d{2}-\d{2}$/.test(startDateStr)) {
        const startUtc = new Date(`${startDateStr}T00:00:00Z`);
        const diffDays = Math.floor((targetUtc.getTime() - startUtc.getTime()) / 86400000);
        if (diffDays < 0)
            return false;
        if (med.duree_jours && med.duree_jours > 0 && diffDays >= med.duree_jours)
            return false;
        if (med.frequence === 'tous_les_2_jours')
            return diffDays % 2 === 0;
    }
    else if (med.frequence === 'tous_les_2_jours') {
        const epochDay = Math.floor(targetUtc.getTime() / 86400000);
        return epochDay % 2 === 0;
    }
    if (med.frequence === 'jours_specifiques' || med.frequence === 'hebdomadaire') {
        const allowed = med.jours_semaine && med.jours_semaine.length > 0 ? med.jours_semaine : [1];
        return allowed.includes(getIsoDay(targetUtc));
    }
    return true;
}
function evaluateMedicationAlert(presc, med, alertDaysBeforeRunout, defaultReserveThreshold, todayUtc) {
    if (!med.active)
        return null;
    // Cas 2 : Traitement en réserve / si besoin (seuil fixe)
    if (med.en_reserve || med.frequence === 'si_besoin') {
        const threshold = med.seuil_alerte_reserve ?? defaultReserveThreshold;
        if (med.stock_actuel < threshold) {
            return {
                nom: med.nom,
                dosage: med.dosage,
                stockActuel: med.stock_actuel,
                reason: `Traitement en réserve sous le seuil d'alerte (${med.stock_actuel} < ${threshold} unités)`,
            };
        }
        return null;
    }
    const dailyDose = med.prises_par_jour.reduce((sum, s) => sum + (s.quantite || 0), 0);
    if (dailyDose <= 0)
        return null;
    // Cas 1a : Quotidien -> formule directe
    if (med.frequence === 'quotidien') {
        const daysRemaining = Math.floor(med.stock_actuel / dailyDose);
        if (daysRemaining <= alertDaysBeforeRunout) {
            const runoutDate = new Date(todayUtc.getTime() + daysRemaining * 86400000);
            return {
                nom: med.nom,
                dosage: med.dosage,
                stockActuel: med.stock_actuel,
                reason: `Rupture estimée dans ${daysRemaining} jour(s) (vers le ${formatDateCH(runoutDate)})`,
            };
        }
        return null;
    }
    // Cas 1b : Non quotidien -> simulation calendaire jour par jour
    let remaining = med.stock_actuel;
    for (let offset = 0; offset <= 365; offset++) {
        const simDate = new Date(todayUtc.getTime() + offset * 86400000);
        if (isScheduledOnDate(med, simDate, presc.date_emission)) {
            remaining -= dailyDose;
            if (remaining <= 0) {
                if (offset <= alertDaysBeforeRunout) {
                    return {
                        nom: med.nom,
                        dosage: med.dosage,
                        stockActuel: med.stock_actuel,
                        reason: `Rupture estimée dans ${offset} jour(s) (le ${formatDateCH(simDate)})`,
                    };
                }
                return null;
            }
        }
    }
    return null;
}
function createSmtpTransporter() {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT || 587);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    if (!host || !user || !pass) {
        return null;
    }
    return nodemailer_1.default.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
    });
}
/**
 * Tâche planifiée quotidienne (08:00 heure suisse / Europe/Zurich) :
 * Vérifie les stocks de médicaments de chaque utilisateur et envoie un e-mail de rappel avant rupture.
 */
exports.checkMedicationStockAlerts = (0, scheduler_1.onSchedule)({
    schedule: 'every day 08:00',
    timeZone: 'Europe/Zurich',
    region: 'europe-west6',
}, async () => {
    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);
    const todayUtc = new Date(`${todayIso}T00:00:00Z`);
    const transporter = createSmtpTransporter();
    const userDocRefs = await db.collection('users').listDocuments();
    firebase_functions_1.logger.info(`Vérification quotidienne des stocks Vitals pour ${userDocRefs.length} dossier(s).`);
    for (const userRef of userDocRefs) {
        try {
            const notifSnap = await userRef
                .collection('settings')
                .doc('medicationNotifications')
                .get();
            if (!notifSnap.exists)
                continue;
            const notif = notifSnap.data();
            if (!notif.enabled || !notif.email || notif.lastAlertSentDate === todayIso) {
                continue;
            }
            const alertDays = notif.alertDaysBeforeRunout ?? 6;
            const reserveThreshold = notif.reserveLowThreshold ?? 4;
            const prescSnap = await userRef
                .collection('prescriptions')
                .where('status', '==', 'active')
                .get();
            const alerts = [];
            for (const docSnap of prescSnap.docs) {
                const presc = docSnap.data();
                for (const med of presc.medicaments || []) {
                    const alert = evaluateMedicationAlert(presc, med, alertDays, reserveThreshold, todayUtc);
                    if (alert)
                        alerts.push(alert);
                }
            }
            if (alerts.length === 0)
                continue;
            const lines = alerts
                .map((a) => `- ${a.nom} ${a.dosage} (stock restant : ${a.stockActuel} u.) : ${a.reason}`)
                .join('\n');
            const emailBody = `Bonjour,

Vitals a détecté ${alerts.length} médicament(s) nécessitant un réapprovisionnement prochain en pharmacie :

${lines}

Pensez à anticiper les week-ends et délais de commande en pharmacie.

---
Avertissement : Ce message est un rappel automatique de suivi de stock uniquement. Vitals ne pose aucun diagnostic et ne modifie aucun traitement.`;
            if (transporter) {
                await transporter.sendMail({
                    from: process.env.SMTP_FROM || process.env.SMTP_USER,
                    to: notif.email,
                    subject: `[Vitals] Rappel réapprovisionnement (${alerts.length} médicament(s))`,
                    text: emailBody,
                });
                await notifSnap.ref.set({ lastAlertSentDate: todayIso }, { merge: true });
                firebase_functions_1.logger.info(`Alerte e-mail envoyée à ${notif.email} (${alerts.length} médicament(s)).`);
            }
            else {
                firebase_functions_1.logger.warn(`SMTP non configuré : alerte non envoyée pour ${userRef.id} (${alerts.length} médicament(s)).`);
            }
        }
        catch (err) {
            firebase_functions_1.logger.error(`Erreur lors du contrôle stock pour ${userRef.id}`, err);
        }
    }
});
//# sourceMappingURL=index.js.map