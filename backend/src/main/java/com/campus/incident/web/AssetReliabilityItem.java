package com.campus.incident.web;

import java.math.BigDecimal;

/**
 * One row of the equipment reliability report. Every number has one decimal.
 *
 * @param mtbfHours hours of use per failure; {@code null} when the unit was never used
 * @param avgRepairHours average time from report to resolve; {@code null} when nothing was resolved
 * @param complaints thumbs-down answers to "Was it working?" after a return in the window (#409)
 * @param complaintsPer100h complaints per 100 hours of use, same 10-hour floor as failures
 * @param vsModel how many times more often the unit fails than the other units of its model;
 *     {@code null} when its twins have less than 10 hours of use together or never failed
 */
public record AssetReliabilityItem(
        Long assetId,
        String assetName,
        String model,
        String status,
        int failures,
        int severeFailures,
        BigDecimal usageHours,
        BigDecimal failuresPer100h,
        BigDecimal mtbfHours,
        BigDecimal avgRepairHours,
        BigDecimal vsModel,
        ReliabilityLevel level,
        String reason,
        int complaints,
        BigDecimal complaintsPer100h) {}
