---
layout: default
title: Limit wyborców i płatności
description: Sprawdź koszt przed zatwierdzeniem wyborów, dodaj wyborców po zatwierdzeniu i sprawdź stan płatności.
lang: pl
nav_exclude: true
---

<div class="voter-limit-guide" lang="pl" markdown="1">

# Limit wyborców i płatności

[English](voter_limit_payments.md) · Polski · [Español](voter_limit_payments_es.md)

**Limit wyborców** określa, ile osób możesz umieścić na liście wyborców w danych wyborach. Koszt zależy od liczby osób na liście, nawet jeśli głos odda mniej osób.

* **Przygotowujesz wybory?** [Sprawdź wycenę](#wycena) przed ich zatwierdzeniem.
* **Wybory już zatwierdzone?** [Dodaj wyborców przed głosowaniem lub w jego trakcie](#po-zatwierdzeniu).
* **Po płatności** [sprawdź jej stan lub odszukaj potwierdzenie](#sprawdz-platnosc).

{: .voter-limit-preview }
> **Zapowiedź funkcji.** Zrzuty ekranu przedstawiają angielską wersję testową. Aby chronić prywatność wyborców, ukryliśmy ich adresy e-mail. Pominęliśmy też przykładowe kwoty i limity, ponieważ ceny mogą się zmienić. Sprawdź wycenę swoich wyborów.

## Przygotuj listę wyborców

1. W edytorze otwórz **Manage Voters**. Wybierz **Yes**, aby ograniczyć głosowanie do osób z listy.
2. Aby wysłać zaproszenia e-mailem, wybierz **BetterVoting-managed voter IDs**, a następnie **Add Voters**.
3. Wpisz każdy adres w osobnym wierszu i wybierz **Submit** albo wybierz **Select File** i prześlij plik CSV z kolumną `email`. Sprawdź, czy wpisy się nie powtarzają, i przejrzyj listę po zakończeniu przesyłania.

![W panelu Manage Voters zaznaczono Yes i BetterVoting-managed voter IDs. Poniżej jest przycisk Add Voters.](../images/payment-voters.png)

## Sprawdź wycenę
{: #wycena }

Otwórz **Publish & Share** i sprawdź informację nad przyciskiem **Finalize Election**. Jeśli widzisz **No cost to finalize**, możesz zatwierdzić wybory bezpłatnie w BetterVoting.

Jeśli widzisz **Cost to Finalize Election**, sprawdź trzy pozycje.

* **Liczba wyborców.** Jeśli nie zgadza się z Twoją listą, wróć do **Manage Voters** i sprawdź wpisy.
* **Increase Voter Limit.** Sprawdź, o ile osób wzrośnie limit. Wiersz **Already paid**, jeśli jest widoczny, wskazuje opłaconą wcześniej część limitu.
* **Total.** To kwota do zapłaty. Przed dokonaniem płatności porównaj ją z kwotą na stronie płatności.

![Wycena pokazuje zwiększenie limitu i łączną kwotę do zapłaty. Przykładowe wartości są ukryte.](../images/payment-quote.png)

## Zatwierdź wybory i w razie potrzeby zapłać

1. Sprawdź kartę do głosowania, ustawienia i czas rozpoczęcia. Zatwierdzenie blokuje edycję ustawień i usuwa głosy testowe. **Jeśli nie ustawisz terminu rozpoczęcia, głosowanie ruszy od razu.**
2. Wybierz **Finalize Election**. Aby wrócić do edycji, wybierz **Cancel**.
3. Jeśli trzeba zapłacić, wybierz **Proceed to Payment**. Sprawdź kwotę w serwisie Stripe i wybierz **Pay** tylko raz. Anulowanie płatności pozostawia limit bez zmian.

![Okno zatwierdzania z przyciskami Cancel i Proceed to Payment. Kwota jest ukryta.](../images/payment-confirm.png)

## Sprawdź potwierdzenie i zaproś wyborców

Poczekaj na komunikat **Your election is finalized!** Jeśli nadal widzisz **Confirming payment**, [sprawdź stan płatności](#sprawdz-platnosc), zanim przejdziesz dalej.

![Okno z komunikatem Payment received i przyciskami Not Now oraz Email My Voters.](../images/payment-finalized.png)

**Zaproszenia wysyłasz osobno.** Wybierz **Email My Voters**, aby otworzyć **Manage Voters**, albo **Not Now**, aby zrobić to później. Wybierz **Draft Email Blast** i przed wysłaniem sprawdź odbiorców oraz treść wiadomości.

## Dodawanie wyborców po zatwierdzeniu wyborów
{: #po-zatwierdzeniu }

**Wybory zatwierdzono bezpłatnie?** Do istniejącej listy możesz dopisać kolejne osoby zarówno przed planowanym rozpoczęciem głosowania, jak i w jego trakcie. Ostatnią osobę mieszczącą się w limicie dodasz bezpłatnie. Dodanie kolejnej wymaga zwiększenia limitu, nawet jeśli wcześniej był już podnoszony.

Otwórz **Manage Voters → Add Voters**. Zachowaj kopię nowych wpisów i prześlij je.

{: .voter-limit-flow }
* **Czy cała lista zmieści się w obecnym limicie?**
* **Tak, limit nie zostanie przekroczony** Dokończ dodawanie wyborców. Płatność nie jest potrzebna.
* **Nie, lista przekroczy limit** Sprawdź łączną liczbę wyborców i kwotę. Zapłać za zwiększenie limitu, wróć do **Add Voters** i **ponownie prześlij nowe wpisy**.
* **Sprawdź listę** Przed wysłaniem zaproszeń wyszukaj nowych wyborców na liście.

**Dlaczego trzeba ponowić zgłoszenie?** Płatność zwiększa limit, ale nie zapisuje oczekujących wpisów. Prześlij tylko nowe wpisy. Nie musisz ponownie zatwierdzać wyborów.

![Wyszukaj dodane osoby w polu Search pod nagłówkiem Email. Wszystkie adresy są zasłonięte.](../images/payment-list.png)

Aby zaprosić tylko jedną osobę, otwórz jej wpis i wybierz **Draft Email**. Przed wysłaniem wiadomości grupowej sprawdź listę odbiorców.

**Nie widzisz opcji Add Voters?** Sprawdź, czy masz uprawnienia właściciela lub administratora wyborów i czy wybory korzystają z listy wyborców. Jeśli podczas zatwierdzania wybory były dostępne dla wszystkich, nie można już ograniczyć ich do osób z listy.

## Sprawdź płatność i odszukaj potwierdzenie
{: #sprawdz-platnosc }

**Gdzie znajdę potwierdzenie?** Odszukaj w poczcie wiadomość **BetterVoting Payment Receipt**. Sprawdź nazwę wyborów, zmianę limitu i zapłaconą kwotę. Wybierz **View Stripe receipt**, aby zobaczyć potwierdzenie w Stripe.

**Potwierdzenie się opóźnia lub strona płatności została zamknięta?** Po wybraniu **Pay** nie płać ponownie, dopóki nie sprawdzisz stanu płatności. Otwórz wybory w **My Elections & Polls**. Jeśli płatność dotyczyła zatwierdzenia wyborów, sprawdź **Publish & Share**. Jeśli chodziło o dodanie wyborców, sprawdź **Manage Voters**.

**Mam potwierdzenie, ale nic się nie zmieniło.** Napisz do zespołu, korzystając z odnośnika do poczty na dole strony [BetterVoting](https://bettervoting.com/). Opisz, co widzisz na ekranie, i podaj czas płatności. Pomiń listy wyborców, dane karty i prywatne odnośniki do potwierdzeń.

</div>
