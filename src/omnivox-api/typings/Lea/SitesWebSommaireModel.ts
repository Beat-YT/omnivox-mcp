import { ResponseEnvelope } from "../ResponseEnvelope";

export namespace SitesWebSommaireModel {
    export interface ResponseModel extends ResponseEnvelope {
        ListeInfosSitesWeb: InfosSitesWeb[];
        AnSessionDisponible: AnSessionDisponible;
    }

    export interface AnSessionDisponible {
        AnSessionDisponible: string[];
        AnSessionDefault: string;
    }

    export interface InfosSitesWeb {
        ListeInfosCoursGroupe: InfosCoursGroupe[];
        NomEnseignant: string;
        NbLiens: number;
        OidProf: string;
    }

    export interface InfosCoursGroupe {
        NoCours: string;
        NoGroupe: string;
        NomCours: string;
    }
}
