export interface Imsg {
    to: string;
    from: string;
    subject: string,
    text: string,
    html: string,
    asm?: {groupId: number}
    tracking_settings?: {
        click_tracking?: {
            enable: boolean,
            enable_text: boolean // the plain-text version
        }
    }
    mail_settings?: {
        sandbox_mode?: {
            enable: boolean
        }
    }
};