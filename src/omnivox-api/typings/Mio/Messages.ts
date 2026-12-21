import { ResponseEnvelope } from "../ResponseEnvelope";

export namespace MioModel {
    export interface ResponseModel extends ResponseEnvelope {
        ListeMessages: ListeMessage[];
        IsUpdateRequired: boolean;
        DateHeureServeur: number;
        NbMessagesTotal: number;
        NbMessagesNonLus: number;
        AfficherMessagesCategorie: boolean;
        IsMioBloque: boolean;
        UtilisationQuota?: number;
    }

    export interface MessageResponse extends ResponseEnvelope {
        MioMessage: ListeMessage;
    }

    export interface ListeMessage {
        HasAttachment: boolean;
        NomCompletEnvoyeur: string;
        TitreAfficheEnvoyeur: string;
        NomRecepteur: null;
        PrenomRecepteur: null;
        NomCompletRecepteur: string;
        IndicateurLocal: boolean;
        TailleAttachements: number;
        Id: string;
        Sujet: string;
        TimestampDateEnvoi: number;
        NbAttachements: number;
        ListeDestinataires: ListeDestinataire[];
        OIDEnvoyeur: string;
        NomEnvoyeur: string;
        PrenomEnvoyeur: string;
        NumeroEnvoyeur: string;
        CouleurProfileEnvoyeur: null;
        DateFinAbsenceEnvoyeur: number;
        DateFinAbsenceEnvoyeurDescription: string;
        IsEnvoyeurSearchable: boolean;
        ExtraitMessage: string;
        Message: string;
        Unread: boolean;
        Indicateurs: Indicateurs;
        NbDestinataires: number;
        AffichePhoto: boolean;
        AfficheNoDa: boolean;
        OIDRecepteur: string | null;
        Attachements: Attachement[];
        Images: null;
        MioEnvoi: boolean;
        IsDansCorbeille: boolean;
        IDMessageReply: string;
        DerniereAction: number;
        NomCategorie: string;
        AfficheDestinataire: boolean;
        TypeIndividu: number;
        ImageTypeIndividu: string;
        IsPeutVisualiser: boolean;
        NbLectures: number;
        IsIncludeOriginal: boolean;
        IsBrouillon: boolean;
    }

    export interface UploadResponse {
        Attachements: Attachement[];
    }

    export interface Attachement {
        IDFichierAttachement: string;
        /** null on a file that was uploaded but not sent yet */
        IDMessage: string | null;
        NomFichier: string;
        ContentType: string;
        TailleOctet: number;
        DateHeureCreation: number;
        Etat: number;
        Contenu: null;
    }

    export interface Indicateurs {
        Drapeau: boolean;
        ARelire: boolean;
    }

    export interface ListeDestinataire {
        OID: string;
        NomComplet: string;
        NomFormat: string;
        TypeIndividu: string;
        DateVisualisation: number;
        DateFinAbsenceString: null | string;
        DateFinAbsence: number;
        IsAbsent: boolean;
        NomCompletAvecAbsence: null;
        IsSearchable: boolean;
        Numero: null | string;
    }
}