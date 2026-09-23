package com.local.williamsms.api

import java.net.Inet4Address
import java.net.NetworkInterface

fun localIpv4Address(): String {
    return NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
        .asSequence()
        .filter { it.isUp && !it.isLoopback }
        .flatMap { it.inetAddresses.toList().asSequence() }
        .filterIsInstance<Inet4Address>()
        .firstOrNull { it.isSiteLocalAddress }
        ?.hostAddress
        ?: "Tidak terhubung"
}
