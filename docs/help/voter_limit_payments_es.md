---
layout: default
title: Límite de votantes y pagos
description: Revisa el coste antes de confirmar una elección, añade votantes después de confirmarla y comprueba el estado de un pago.
lang: es
nav_exclude: true
---

<div class="voter-limit-guide" lang="es" markdown="1">

# Límite de votantes y pagos

[English](voter_limit_payments.md) · [Polski](voter_limit_payments_pl.md) · Español

El **límite de votantes** indica a cuántas personas puedes incluir en la lista de una elección. El importe depende del tamaño de la lista, aunque voten menos personas.

* **¿Estás preparando la elección?** [Revisa el presupuesto](#presupuesto) antes de confirmarla.
* **¿Ya la confirmaste?** [Añade votantes antes o durante la votación](#despues-de-confirmar).
* **¿Ya pagaste?** [Comprueba el estado del pago o busca tu recibo](#comprobar-pago).

{: .voter-limit-preview }
> **Vista previa.** Las capturas muestran una versión de prueba en inglés. Ocultamos las direcciones de correo para proteger la privacidad de los votantes. Los importes y límites de ejemplo se han omitido porque las tarifas pueden cambiar. Consulta el presupuesto de tu elección.

## Prepara la lista de votantes

1. Abre **Manage Voters** en el editor. Elige **Yes** para restringir el voto a las personas de la lista.
2. Para enviar invitaciones por correo, selecciona **BetterVoting-managed voter IDs** y luego **Add Voters**.
3. Escribe una dirección por línea y pulsa **Submit**, o usa **Select File** para subir un archivo CSV con una columna llamada `email`. Revisa los duplicados y comprueba la lista cuando termine la carga.

![En Manage Voters están seleccionadas las opciones Yes y BetterVoting-managed voter IDs. Debajo aparece Add Voters.](../images/payment-voters.png)

## Revisa el presupuesto
{: #presupuesto }

Abre **Publish & Share** y mira encima de **Finalize Election**. Si ves **No cost to finalize**, puedes confirmar la elección en BetterVoting sin pagar.

Si aparece **Cost to Finalize Election**, comprueba estos tres datos.

* **Número de votantes.** Si no coincide con tu lista, vuelve a **Manage Voters** y revísala.
* **Increase Voter Limit.** Comprueba cuántos votantes más podrás incluir. La fila **Already paid**, si aparece, indica la capacidad que ya pagaste.
* **Total.** Es el importe pendiente. Antes de pagar, comprueba que coincida con el total en la pantalla de pago.

![El presupuesto distingue entre el aumento del límite y el total pendiente. Se han ocultado los valores del ejemplo.](../images/payment-quote.png)

## Confirma la elección y paga si corresponde

1. Revisa la boleta, la configuración y la hora de inicio. Al confirmar la elección se bloquea la configuración y se eliminan los votos de prueba. **Si no fijaste una hora de inicio, la votación se abre de inmediato.**
2. Pulsa **Finalize Election**. Para hacer cambios, elige **Cancel**.
3. Si hay que pagar, selecciona **Proceed to Payment**. Revisa el total en Stripe, el servicio de pagos, y pulsa **Pay** una sola vez. Si cancelas el pago, el límite no cambia.

![La ventana de confirmación ofrece Cancel y Proceed to Payment. El importe está oculto.](../images/payment-confirm.png)

## Comprueba la confirmación e invita a los votantes

Espera a ver **Your election is finalized!** Si sigue apareciendo **Confirming payment**, [comprueba el estado del pago](#comprobar-pago) antes de continuar.

![La confirmación indica Payment received y ofrece Not Now y Email My Voters.](../images/payment-finalized.png)

**Las invitaciones se envían por separado.** Pulsa **Email My Voters** para abrir **Manage Voters**, o **Not Now** para hacerlo más tarde. Selecciona **Draft Email Blast** y revisa los destinatarios y el mensaje antes de enviarlo.

## Añadir votantes después de confirmar la elección
{: #despues-de-confirmar }

**¿Confirmaste la elección sin pagar?** Puedes añadir personas a una lista existente tanto antes del inicio programado como durante la votación. Si una persona ocupa la última plaza disponible, no hay ningún cargo. Para añadir a alguien más tendrás que aumentar el límite, aunque ya hayas pagado antes.

Abre **Manage Voters → Add Voters**. Conserva una copia de los nuevos datos y envíalos.

{: .voter-limit-flow }
* **¿Cabe la lista completa dentro del límite actual?**
* **Sí, no supera el límite** Termina de añadir a los votantes. No hay que pagar.
* **No, supera el límite** Comprueba el número total de votantes y el importe. Paga el aumento, vuelve a **Add Voters** y **envía de nuevo los datos de los nuevos votantes**.
* **Verifica la lista** Busca a los nuevos votantes antes de enviar las invitaciones.

**¿Por qué tengo que enviar los datos otra vez?** El pago aumenta el límite, pero no guarda los datos pendientes. Envía solo los nuevos registros. No tienes que volver a confirmar la elección.

![Busca a los nuevos votantes con el campo Search debajo de Email. Todas las direcciones están ocultas.](../images/payment-list.png)

Para invitar a una sola persona, abre su ficha y selecciona **Draft Email**. Antes de un envío grupal, comprueba a quiénes llegará el mensaje.

**¿No ves Add Voters?** Comprueba que seas propietario o administrador de la elección y que esta use una lista de votantes. Una elección sin restricciones no puede pasar a usar una lista después de confirmarse.

## Comprueba el pago y busca tu recibo
{: #comprobar-pago }

**¿Dónde está mi recibo?** Busca el correo **BetterVoting Payment Receipt**. Comprueba la elección, el aumento del límite y el total pagado. Selecciona **View Stripe receipt** para ver el comprobante.

**¿Se retrasa la confirmación o saliste de la pantalla de pago?** Si ya pulsaste **Pay**, evita pagar de nuevo mientras lo compruebas. Abre la elección desde **My Elections & Polls**. Si estabas confirmando la elección, revisa **Publish & Share**. Si estabas añadiendo votantes, revisa **Manage Voters**.

**Tengo un recibo pero nada ha cambiado.** Usa el enlace de correo al pie de [BetterVoting](https://bettervoting.com/). Describe lo que ves y cuándo pagaste. Omite la lista de votantes, los datos de la tarjeta y los enlaces privados del recibo.

</div>
